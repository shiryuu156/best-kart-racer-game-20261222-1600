// The race: the countdown, the laps, the positions, the finish and the results.
// The world steps every kart, the items and the projectiles, and reports what
// happened as events so the loop can play sounds and announce them. It draws
// nothing and takes no input: the loop supplies the player's drive each step.

import { FIELD, ITEM, LAPS, RACERS, STEP } from './config.js';
import { aiDrive, aiSkill, aiUseItem, createKart, separate, stepKart } from './karts.js';
import { buildTrack, gridSlots, pointAt, project } from './track.js';
import { createBoxes, createPads, spinKart, stepBoxes, stepOil, stepPads, stepShell, useItem } from './items.js';

export const EVENT_PICKUP = 1;
export const EVENT_USE = 2;
export const EVENT_SPIN = 4;
export const EVENT_BLOCKED = 8;
export const EVENT_LAP = 16;
export const EVENT_FINISH = 32;
export const EVENT_COUNT = 64;
export const EVENT_GO = 128;

const COUNTDOWN = 3;

/** The largest progress jump one step may add: real driving moves ~8 px a step. */
const MAX_DELTA = 40;

/** A distance along the loop as a distance from the start/finish line (0..length). */
export function raceDist(track, distance) {
  return (((distance - track.startDist) % track.length) + track.length) % track.length;
}

export function createWorld(random) {
  const track = buildTrack();
  const state = {
    track,
    karts: [],
    boxes: [],
    pads: [],
    shells: [],
    oils: [],
    screen: 'title',
    countdown: COUNTDOWN,
    raceMs: 0,
    lapTimes: [],
    bestLapMs: 0,
    message: '',
    messageTime: 0,
    winner: null,
    results: null,
    time: 0,
  };

  function reset() {
    const slots = gridSlots(track);
    // The player starts last on the grid: slot 5 (row 3, right side).
    const order = [5, 0, 1, 2, 3, 4];
    state.karts = RACERS.map((def, i) => {
      const kart = createKart(def, slots[order[i]], def.isPlayer ? 1 : aiSkill(i, random));
      const proj = project(track, kart.x, kart.y, track.startIndex);
      kart.projIndex = proj.index;
      // Progress is measured from the start/finish line: the grid sits a few
      // dozen pixels behind it, so every kart starts a little negative.
      kart.progress = raceDist(track, proj.distance) - track.length;
      kart.lapStart = 0;
      return kart;
    });
    state.boxes = createBoxes(track);
    state.pads = createPads(track);
    state.shells = [];
    state.oils = [];
    state.screen = 'title';
    state.countdown = COUNTDOWN;
    state.raceMs = 0;
    state.lapTimes = [];
    state.bestLapMs = 0;
    state.message = '';
    state.messageTime = 0;
    state.winner = null;
    state.results = null;
    state.time = 0;
  }

  function player() {
    return state.karts.find((k) => k.isPlayer);
  }

  /** Rank every kart by race progress (finished karts by finish time first). */
  function rank() {
    const sorted = [...state.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    sorted.forEach((kart, i) => {
      kart.position = i + 1;
    });
    return sorted;
  }

  function showMessage(text, seconds) {
    state.message = text;
    state.messageTime = seconds;
  }

  function finishRace() {
    const me = player();
    const sorted = rank();
    state.results = sorted.map((kart) => ({
      name: kart.name,
      color: kart.color,
      isPlayer: kart.isPlayer,
      position: kart.position,
      totalMs: kart.finished ? kart.finishMs : state.raceMs,
      finished: kart.finished,
    }));
    state.winner = sorted[0];
    state.screen = 'over';
    return state.results;
  }

  /** Cross the line after the last lap: record the finish and, for the player, end the race. */
  function crossLine(kart) {
    kart.finished = true;
    kart.finishMs = state.raceMs;
    if (kart.isPlayer) {
      finishRace();
      return EVENT_FINISH;
    }
    return 0;
  }

  /**
   * One fixed step of the race while it runs. `drive` is the player's input for
   * this step. Returns the events of the step as bit flags.
   */
  function step(dt, drive) {
    let events = 0;
    state.time += dt;
    if (state.messageTime > 0) state.messageTime -= dt;

    if (state.screen === 'countdown') {
      const before = Math.ceil(state.countdown);
      state.countdown -= dt;
      if (Math.ceil(state.countdown) !== before && state.countdown > 0) events |= EVENT_COUNT;
      if (state.countdown <= 0) {
        state.screen = 'play';
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.screen !== 'play') return events;

    state.raceMs += dt * 1000;
    const me = player();
    // Rubber band: the player catches up a little from the back of the pack
    // (at most +5% top speed in last place), so a spin never ends the race.
    me.rubber = 1 + 0.05 * (Math.max(0, me.position - 1) / 5);

    for (const kart of state.karts) {
      if (kart.finished) continue;
      const input = kart.isPlayer ? drive : aiDrive(kart, track, state);
      stepKart(kart, dt, input, track);
      // Progress along the lap, from the kart's projection onto the centreline.
      const proj = project(track, kart.x, kart.y, kart.projIndex);
      kart.projIndex = proj.index;
      // Progress as a running total from the start line: the projection wraps
      // each lap, so take the wrapped step and clamp it (real driving moves
      // ~8 px a step; the clamp only stops jumps from the shortcut's cut).
      const wrapped = raceDist(track, proj.distance);
      const prev = ((kart.progress % track.length) + track.length) % track.length;
      let stepDelta = wrapped - prev;
      if (stepDelta > track.length / 2) stepDelta -= track.length;
      if (stepDelta < -track.length / 2) stepDelta += track.length;
      stepDelta = Math.max(-MAX_DELTA, Math.min(MAX_DELTA, stepDelta));
      kart.progress += stepDelta;
      // Lap 1 until the line is crossed a full lap after the start: progress is
      // negative on the grid, so lap 1 spans progress < length, lap 2 the next
      // length, and lap LAPS + 1 means the race is done.
      const lap = kart.progress < 0 ? 1 : Math.min(LAPS + 1, Math.floor(kart.progress / track.length) + 1);
      if (lap > kart.lap && kart.lap <= LAPS) {
        const lapMs = state.raceMs - kart.lapStart;
        kart.lapStart = state.raceMs;
        if (kart.isPlayer) {
          state.lapTimes.push(lapMs);
          if (!state.bestLapMs || lapMs < state.bestLapMs) state.bestLapMs = lapMs;
          if (lap <= LAPS) {
            showMessage(lap === LAPS ? 'Final lap!' : `Lap ${lap}`, 1.6);
            events |= EVENT_LAP;
          }
        }
        kart.lap = lap;
      }
      if (kart.lap > LAPS && !kart.finished) {
        events |= crossLine(kart);
        if (state.screen !== 'play') break;
      }
    }

    // Kart-to-kart contact.
    for (let i = 0; i < state.karts.length; i += 1) {
      for (let j = i + 1; j < state.karts.length; j += 1) {
        separate(state.karts[i], state.karts[j]);
      }
    }

    // Items: boxes, pads, AI judgement, shells and oil.
    stepBoxes(state.boxes, state.karts, random, (kart) => {
      if (kart.isPlayer) events |= EVENT_PICKUP;
    });
    stepPads(state.pads, state.karts, (kart) => {
      if (kart.isPlayer) events |= EVENT_USE;
    });
    for (const kart of state.karts) {
      if (kart.finished || kart.spinTime > 0) continue;
      const choice = kart.isPlayer ? null : aiUseItem(kart, state);
      if (choice) {
        const spawned = useItem(kart);
        if (spawned && spawned.type === 'shell') state.shells.push(spawned);
        else if (spawned && spawned.type === 'oil') state.oils.push(spawned);
      }
    }
    for (let i = state.shells.length - 1; i >= 0; i -= 1) {
      const shell = state.shells[i];
      const res = stepShell(shell, state.karts, dt);
      if (res.hit) {
        const outcome = spinKart(res.hit);
        if (res.hit.isPlayer) events |= outcome === 'spin' ? EVENT_SPIN : EVENT_BLOCKED;
        state.shells.splice(i, 1);
      } else if (res.done) state.shells.splice(i, 1);
    }
    for (let i = state.oils.length - 1; i >= 0; i -= 1) {
      const oil = state.oils[i];
      const res = stepOil(oil, state.karts, dt);
      if (res.hit) {
        const outcome = spinKart(res.hit);
        if (res.hit.isPlayer) events |= outcome === 'spin' ? EVENT_SPIN : EVENT_BLOCKED;
        state.oils.splice(i, 1);
      } else if (res.done) state.oils.splice(i, 1);
    }

    rank();
    // The race also ends once every kart has finished (the player is last).
    if (state.karts.every((k) => k.finished) && state.screen === 'play') finishRace();
    return events;
  }

  function startRace() {
    reset();
    state.screen = 'countdown';
    state.countdown = COUNTDOWN;
  }

  /** The player uses the item they hold (Space). Returns the spawned event, if any. */
  function usePlayerItem() {
    const me = player();
    if (!me || !me.item || me.finished) return null;
    const spawned = useItem(me);
    if (spawned && spawned.type === 'shell') state.shells.push(spawned);
    else if (spawned && spawned.type === 'oil') state.oils.push(spawned);
    return spawned;
  }

  /** Put the player back on the centreline (R): a slow recovery, not a shortcut. */
  function resetPlayer() {
    const me = player();
    if (!me || me.finished || state.screen !== 'play') return;
    const p = pointAt(track, me.progress);
    me.x = p.x;
    me.y = p.y;
    me.angle = p.angle;
    me.speed = 0;
    me.spinTime = 0;
    me.boostTime = 0;
  }

  reset();
  return { state, reset, step, startRace, usePlayerItem, resetPlayer, rank, player };
}
