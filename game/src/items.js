// Items: the boxes on the track, what they hand out, and what each item does —
// boost, shell, oil slick and shield — plus the boost pads painted on the asphalt.
// The world owns the lists; this module owns the rules for each item.

import { BOOST_PADS, ITEM, ITEM_BOX_AT } from './config.js';
import { onShortcut, pointAt } from './track.js';

export const ITEM_KINDS = ['boost', 'shell', 'oil', 'shield'];

/** The item boxes, one per configured spot along the lap. */
export function createBoxes(track) {
  return ITEM_BOX_AT.map((at, i) => {
    const lateral = i % 2 === 0 ? -34 : 34;
    const p = pointAt(track, at * track.length);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    return {
      x: p.x + nx * lateral,
      y: p.y + ny * lateral,
      active: true,
      timer: 0,
      bob: i * 0.7,
    };
  });
}

/** The boost pads, placed on the asphalt at their configured spots. */
export function createPads(track) {
  return BOOST_PADS.map((pad) => {
    const p = pointAt(track, pad.at * track.length);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    return { x: p.x + nx * pad.lateral, y: p.y + ny * pad.lateral, angle: p.angle };
  });
}

/** A random item from the seeded generator, weighted toward boost and shell. */
export function randomItem(random) {
  const roll = random();
  if (roll < 0.32) return 'boost';
  if (roll < 0.62) return 'shell';
  if (roll < 0.84) return 'oil';
  return 'shield';
}

/** Step the boxes: respawn timers, and hand an item to any kart driving through. */
export function stepBoxes(boxes, karts, random, onPickup) {
  for (const box of boxes) {
    box.bob += 1 / 60;
    if (!box.active) {
      box.timer -= 1 / 60;
      if (box.timer <= 0) box.active = true;
      continue;
    }
    for (const kart of karts) {
      if (kart.finished || kart.item) continue;
      const dx = kart.x - box.x;
      const dy = kart.y - box.y;
      if (dx * dx + dy * dy < ITEM.pickupRadius * ITEM.pickupRadius) {
        kart.item = randomItem(random);
        box.active = false;
        box.timer = ITEM.boxRespawn;
        onPickup(kart);
        break;
      }
    }
  }
}

/** Step the boost pads: any kart crossing one gets a short boost. */
export function stepPads(pads, karts, onBoost) {
  for (const pad of pads) {
    for (const kart of karts) {
      if (kart.finished) continue;
      const dx = kart.x - pad.x;
      const dy = kart.y - pad.y;
      if (dx * dx + dy * dy < 46 * 46) {
        if (kart.boostTime <= 0.05) {
          kart.boostTime = Math.max(kart.boostTime, 0.7);
          onBoost(kart);
        }
      }
    }
  }
}

/**
 * Use the item a kart holds. Returns an event for the world to act on:
 * 'boost' | 'shield' apply at once; 'shell' and 'oil' spawn a projectile or a
 * puddle the world tracks. The kart's item is spent either way.
 */
export function useItem(kart) {
  const kind = kart.item;
  if (!kind) return null;
  kart.item = null;
  kart.cooldown = 0.8;
  if (kind === 'boost') {
    kart.boostTime = Math.max(kart.boostTime, ITEM.boostTime);
    return { type: 'boost', kart };
  }
  if (kind === 'shield') {
    kart.shieldTime = ITEM.shieldTime;
    return { type: 'shield', kart };
  }
  if (kind === 'shell') {
    return {
      type: 'shell',
      kart,
      x: kart.x + Math.cos(kart.angle) * 34,
      y: kart.y + Math.sin(kart.angle) * 34,
      angle: kart.angle,
      travelled: 0,
      life: ITEM.shellLife,
    };
  }
  return {
    type: 'oil',
    kart,
    x: kart.x - Math.cos(kart.angle) * 34,
    y: kart.y - Math.sin(kart.angle) * 34,
    life: ITEM.oilLife,
    grace: 0.5,
  };
}

/** Step a flying shell: it spins the first rival kart it touches, then is gone. */
export function stepShell(shell, karts, dt) {
  shell.x += Math.cos(shell.angle) * ITEM.shellSpeed * dt;
  shell.y += Math.sin(shell.angle) * ITEM.shellSpeed * dt;
  shell.travelled += ITEM.shellSpeed * dt;
  shell.life -= dt;
  if (shell.life <= 0 || shell.travelled > ITEM.shellRange) return { done: true, hit: null };
  for (const kart of karts) {
    if (kart === shell.kart || kart.finished || kart.spinTime > 0) continue;
    const dx = kart.x - shell.x;
    const dy = kart.y - shell.y;
    if (dx * dx + dy * dy < 34 * 34) return { done: true, hit: kart };
  }
  return { done: false, hit: null };
}

/** Step an oil puddle: its grace runs out, then it spins any kart that touches it. */
export function stepOil(oil, karts, dt) {
  oil.life -= dt;
  if (oil.grace > 0) oil.grace -= dt;
  if (oil.life <= 0) return { done: true, hit: null };
  if (oil.grace > 0) return { done: false, hit: null };
  for (const kart of karts) {
    if (kart.finished || kart.spinTime > 0) continue;
    const dx = kart.x - oil.x;
    const dy = kart.y - oil.y;
    if (dx * dx + dy * dy < 32 * 32) return { done: false, hit: kart };
  }
  return { done: false, hit: null };
}

/** Spin a kart once — unless its shield eats the hit instead. Returns 'spin' or 'blocked'. */
export function spinKart(kart) {
  if (kart.shieldTime > 0) {
    kart.shieldTime = 0;
    return 'blocked';
  }
  if (kart.spinTime > 0) return 'spun';
  kart.spinTime = 1.2;
  kart.boostTime = 0;
  kart.drifting = false;
  kart.driftTime = 0;
  return 'spin';
}
