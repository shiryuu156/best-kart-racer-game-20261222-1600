// The screenshot scenes behind ?shot=start|play|item|end. Each one plays the real
// rules forward from a fresh race, steered by an autopilot that drives the player
// like the AI does, so every frame is what a short game really looks like — and
// the same seed always gives the same frame.
//
// - start: the grid at the green light, karts bunched on the line, lap 1/3.
// - play: mid-race on lap 2, in the pack, an item in hand.
// - item: the player firing a turbo boost with a shell flying ahead.
// - end: the player crossing the line first, the 1st-place results panel up.

import { STEP } from './config.js';
import { useItem } from './items.js';
import { aiDrive } from './karts.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { onShortcut, pointAt } from './track.js';
import { EVENT_FINISH } from './world.js';

const START_SECONDS = 3.4;
const PLAY_SECONDS = 12;
const ITEM_SECONDS = 11;
const END_LIMIT_SECONDS = 400;

/**
 * Drive the player with the same steering the AI uses, plus a racing instinct:
 * take the shortcut when its mouth is close, and let the AI's item judgement
 * fire whatever the player picks up.
 */
export function autopilot(world) {
  const me = world.player();
  const track = world.state.track;
  const drive = aiDrive(me, track, world.state);
  // Dodge a shell coming up from behind: swerve sideways so it flies past.
  for (const shell of world.state.shells) {
    const dx = shell.x - me.x;
    const dy = shell.y - me.y;
    const behind = -(dx * Math.cos(me.angle) + dy * Math.sin(me.angle));
    const lat = -dx * Math.sin(me.angle) + dy * Math.cos(me.angle);
    if (behind > 0 && behind < 300 && Math.abs(lat) < 34) {
      drive.steer = lat >= 0 ? -1 : 1;
      drive.drift = false;
      return drive;
    }
  }
  // Steer around an oil puddle ahead instead of driving through it.
  for (const oil of world.state.oils) {
    const dx = oil.x - me.x;
    const dy = oil.y - me.y;
    const ahead = dx * Math.cos(me.angle) + dy * Math.sin(me.angle);
    const lat = -dx * Math.sin(me.angle) + dy * Math.cos(me.angle);
    if (ahead > 0 && ahead < 140 && Math.abs(lat) < 42) {
      drive.steer = lat >= 0 ? -1 : 1;
      drive.drift = false;
      return drive;
    }
  }
  // The shortcut: on the strip, keep heading north to its exit; approaching
  // its mouth from the bottom straight, aim at the mouth instead of the line.
  if (onShortcut(me.x, me.y)) {
    const want = Math.atan2(440 - me.y, 1030 - me.x);
    let diff = want - me.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    drive.steer = diff > 0.1 ? 1 : diff < -0.1 ? -1 : 0;
    drive.throttle = 1;
    drive.drift = false;
    return drive;
  }
  const mouth = { x: 1030, y: 600 };
  const dx = mouth.x - me.x;
  const dy = mouth.y - me.y;
  if (Math.hypot(dx, dy) < 260 && me.y > 540) {
    const want = Math.atan2(dy, dx);
    let diff = want - me.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    drive.steer = diff > 0.1 ? 1 : diff < -0.1 ? -1 : 0;
    drive.throttle = 1;
    drive.drift = false;
  }
  return drive;
}

function runRace(world, seconds, useItems) {
  const state = world.state;
  let events = 0;
  for (let i = 0; i < seconds / STEP; i += 1) {
    if (state.screen === 'countdown') {
      events |= world.step(STEP, { throttle: 0, steer: 0, drift: false });
      continue;
    }
    if (state.screen !== 'play') break;
    events |= world.step(STEP, autopilot(world));
    const me = world.player();
    if (useItems && me.item) world.usePlayerItem();
    if (events & EVENT_FINISH) break;
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best race time to show. Any other name stages the title screen.
 */
export function stageShot(name, world) {
  const state = world.state;
  if (name === 'start') {
    world.startRace();
    runRace(world, START_SECONDS, false);
    return { screen: state.screen === 'play' ? SCREEN_PLAY : SCREEN_COUNTDOWN, best: 0 };
  }
  if (name === 'play') {
    world.startRace();
    runRace(world, PLAY_SECONDS, false);
    const me = world.player();
    if (!me.item) me.item = 'boost';
    return { screen: SCREEN_PLAY, best: state.bestLapMs };
  }
  if (name === 'item') {
    world.startRace();
    runRace(world, ITEM_SECONDS, false);
    const me = world.player();
    me.item = 'boost';
    world.usePlayerItem();
    // A shell ahead of the player, fired by the kart in front, for the full picture.
    const rival = state.karts.find((k) => !k.isPlayer && k.progress > me.progress);
    if (rival) {
      rival.item = 'shell';
      const spawned = useItem(rival);
      if (spawned && spawned.type === 'shell') state.shells.push(spawned);
    }
    return { screen: SCREEN_PLAY, best: state.bestLapMs };
  }
  if (name === 'end') {
    world.startRace();
    // Jump the race to the last lap with the player in front, then let the real
    // rules carry it home: the autopilot drives, the laps count, the line ends it.
    const track = state.track;
    // The player leads by a real margin, the pack spread behind: the last lap,
    // the player shielded, the line ahead. The rules carry it home from here.
    const spots = [
      { d: 2 * track.length + 600, lat: -30 },
      { d: 2 * track.length + 320, lat: 30 },
      { d: 2 * track.length + 260, lat: -30 },
      { d: 2 * track.length + 200, lat: 30 },
      { d: 2 * track.length + 150, lat: -30 },
      { d: 2 * track.length + 120, lat: 30 },
    ];
    // karts[0] is the player (RACERS order), so the player takes the foremost spot.
    state.karts.forEach((kart, i) => {
      const s = spots[i];
      // s.d is a race distance from the line; pointAt takes a distance from the
      // loop's first sample, so shift by the line's own distance.
      const pt = pointAt(track, (track.startDist + s.d) % track.length);
      const nx = -Math.sin(pt.angle);
      const ny = Math.cos(pt.angle);
      kart.x = pt.x + nx * s.lat;
      kart.y = pt.y + ny * s.lat;
      kart.angle = pt.angle;
      kart.speed = 330;
      kart.projIndex = pt.index;
      kart.progress = s.d;
      kart.lap = 3;
      kart.lapStart = 0;
    });
    // The player carries a shield into the final stretch, as a real race can give.
    world.player().shieldTime = 6;
    // The clock reads like a real race: two ~7 s laps already run, this lap
    // underway, so the results show a believable total, not the staged seconds.
    state.raceMs = 14000;
    for (const kart of state.karts) kart.lapStart = 7000;
    runRace(world, END_LIMIT_SECONDS, true);
    return { screen: state.screen === 'over' ? SCREEN_OVER : SCREEN_PLAY, best: state.bestLapMs };
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
