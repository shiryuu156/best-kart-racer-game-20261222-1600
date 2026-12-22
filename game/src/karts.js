// Karts: one kart's physics (accelerate, steer, drift, boost, spin, off-track),
// and the AI that drives the five computer karts — a lookahead target on the
// centreline, a slow-down for sharp bends, and simple item judgement. No drawing
// and no race rules here: the world owns laps, items and the finish.

import { AI_SKILL, ITEM, KART, TRACK_HALF } from './config.js';
import { onShortcut, onTrack, pointAt, project } from './track.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** A fresh kart at a grid slot. `skill` is the AI's top-speed factor (1 for the player). */
export function createKart(def, slot, skill) {
  return {
    name: def.name,
    color: def.color,
    dark: def.dark,
    isPlayer: !!def.isPlayer,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    speed: 0,
    skill,
    // Race progress, filled in by the world each step.
    progress: 0,
    lap: 1,
    lapStart: 0,
    finished: false,
    finishMs: 0,
    position: 6,
    // Driving state.
    offTrack: false,
    drifting: false,
    driftTime: 0,
    boostTime: 0,
    shieldTime: 0,
    spinTime: 0,
    spinAngle: 0,
    item: null,
    projIndex: 0,
    // Shells and oil this kart dropped, handled by the world.
    cooldown: 0,
  };
}

/**
 * One fixed step of driving. `drive` is {throttle (-1..1), steer (-1..1),
 * drift (bool)}; the world supplies it from the player or the AI. Returns
 * nothing; the kart's fields move.
 */
export function stepKart(kart, dt, drive, track) {
  if (kart.spinTime > 0) {
    kart.spinTime -= dt;
    kart.speed = Math.max(0, kart.speed - 500 * dt);
    kart.spinAngle += dt * 14;
    kart.x += Math.cos(kart.angle) * kart.speed * dt;
    kart.y += Math.sin(kart.angle) * kart.speed * dt;
    if (kart.spinTime <= 0) kart.spinAngle = 0;
    return;
  }

  const onAsphalt = onTrack(track, kart.x, kart.y, kart.projIndex);
  const onCut = onShortcut(kart.x, kart.y);
  kart.offTrack = !onAsphalt;
  let top = KART.topSpeed * kart.skill * (kart.rubber ?? 1);
  if (kart.boostTime > 0) {
    top *= ITEM.boostMult;
    kart.boostTime -= dt;
  }
  if (!onAsphalt) top = Math.min(top, KART.offTrackMax);
  if (onCut) top = Math.min(top, 250);

  // Throttle and drag.
  if (drive.throttle > 0) kart.speed += KART.accel * drive.throttle * dt;
  else if (drive.throttle < 0) {
    kart.speed += (kart.speed > 0 ? -KART.brake : KART.accel * 0.6) * dt;
    if (kart.speed < -KART.reverseMax) kart.speed = -KART.reverseMax;
  } else {
    kart.speed -= kart.speed * KART.drag * dt;
    if (Math.abs(kart.speed) < 2) kart.speed = 0;
  }
  if (kart.speed > top) kart.speed = Math.max(top, kart.speed - 500 * dt);
  if (kart.speed < -KART.reverseMax) kart.speed = -KART.reverseMax;

  // Steering: sharper at speed, sharper still while drifting.
  const speedFactor = clamp(Math.abs(kart.speed) / 200, 0, 1);
  const wantDrift = drive.drift && Math.abs(kart.speed) > 120 && drive.steer !== 0;
  if (wantDrift) {
    kart.drifting = true;
    kart.driftTime += dt;
    // Drifting scrubs a little speed but turns hard.
    kart.speed = Math.max(kart.speed - 26 * dt, 120);
  } else {
    if (kart.drifting && kart.driftTime >= KART.driftMin) kart.boostTime = Math.max(kart.boostTime, KART.driftBoost);
    kart.drifting = false;
    kart.driftTime = 0;
  }
  const turnRate = (kart.drifting ? KART.driftTurn : KART.turn) * speedFactor;
  kart.angle += drive.steer * turnRate * dt * (kart.speed >= 0 ? 1 : -1);

  kart.x += Math.cos(kart.angle) * kart.speed * dt;
  kart.y += Math.sin(kart.angle) * kart.speed * dt;
  if (kart.shieldTime > 0) kart.shieldTime -= dt;
  if (kart.cooldown > 0) kart.cooldown -= dt;
}

/** Push two overlapping karts apart (positions only): the pack must never stack,
 * but contact must not bleed speed — a per-step speed cut here once drained the
 * whole grid to a crawl while the karts sat bumper to bumper. */
export function separate(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const min = KART.radius * 2;
  if (d2 >= min * min || d2 === 0) return;
  const d = Math.sqrt(d2);
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
}

/**
 * The AI's drive for one step: steer toward a point ahead on the centreline,
 * brake for sharp bends, and use its item when the moment is right. Returns a
 * drive object in the same shape stepKart takes. `race` carries the world the
 * AI reads (karts, progress, items) — passed in to keep this module free of it.
 */
export function aiDrive(kart, track, race) {
  const proj = project(track, kart.x, kart.y, kart.projIndex);
  const lookAhead = 90 + Math.abs(kart.speed) * 0.45;
  const target = pointAt(track, proj.distance + lookAhead);
  // A kart far off the line aims at the line itself, not ahead of it.
  const aim = Math.abs(proj.lateral) > TRACK_HALF * 0.7 ? pointAt(track, proj.distance + 30) : target;
  // Overtake: when a rival sits right ahead on our line, pass on the side it
  // is not on, instead of sitting behind it at its speed all lap.
  let lateralShift = 0;
  if (race && race.karts) {
    for (const other of race.karts) {
      if (other === kart || other.finished) continue;
      const dx = other.x - kart.x;
      const dy = other.y - kart.y;
      const fwd = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
      const lat = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
      if (fwd > 0 && fwd < 110 && Math.abs(lat) < 46) {
        lateralShift = lat >= 0 ? -58 : 58;
        break;
      }
    }
  }
  const aimX = aim.x + -Math.sin(aim.angle) * lateralShift;
  const aimY = aim.y + Math.cos(aim.angle) * lateralShift;
  const want = Math.atan2(aimY - kart.y, aimX - kart.x);
  const diff = angleDiff(want, kart.angle);
  const steer = diff > 0.12 ? 1 : diff < -0.12 ? -1 : diff * 4;
  // Brake when the bend ahead is sharp and we are carrying speed.
  const ahead = pointAt(track, proj.distance + 190);
  const bend = Math.abs(angleDiff(ahead.angle, target.angle));
  let throttle = 1;
  if (bend > 0.85 && Math.abs(kart.speed) > 300) throttle = 0.25;
  if (bend > 1.2 && Math.abs(kart.speed) > 330) throttle = -0.4;
  // Drift the hairpin and the S-curve: steer hard with drift held.
  const drift = bend > 0.7 && Math.abs(kart.speed) > 200;
  return { throttle, steer, drift };
}

/** The AI's item judgement, called when it holds an item and its cooldown is out. */
export function aiUseItem(kart, race) {
  if (!kart.item || kart.cooldown > 0) return null;
  if (kart.item === 'boost') {
    // Save it for a straight: fire when the road ahead is straight.
    const proj = project(race.track, kart.x, kart.y, kart.projIndex);
    const ahead = pointAt(race.track, proj.distance + 260);
    const bend = Math.abs(angleDiff(ahead.angle, kart.angle));
    if (bend < 0.3) return 'boost';
    return null;
  }
  if (kart.item === 'shell') {
    // Fire when a rival is ahead within range — or, leading the race, fire it
    // forward anyway to clear the slot for the next box.
    for (const other of race.karts) {
      if (other === kart || other.finished) continue;
      const dd = other.progress - kart.progress;
      if (dd > 0 && dd < 900) return 'shell';
    }
    if (kart.position === 1) return 'shell';
    return null;
  }
  if (kart.item === 'oil') {
    // Drop it when a rival is close behind — or, running last, drop it anyway
    // to clear the slot (it may still catch the pack).
    for (const other of race.karts) {
      if (other === kart || other.finished) continue;
      const dd = kart.progress - other.progress;
      if (dd > 0 && dd < 400) return 'oil';
    }
    if (kart.position === 6) return 'oil';
    return null;
  }
  if (kart.item === 'shield') return 'shield';
  return null;
}

/** AI skill per racer index, with a seeded jitter so no two races are identical. */
export function aiSkill(index, random) {
  return AI_SKILL[index] * (0.97 + random() * 0.06);
}
