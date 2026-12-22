// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, countdown,
// play, paused and over.
//
// ?seed=N fixes the random draws. ?shot=start|play|item|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, LAPS, STEP } from './config.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_ITEM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESET, createInput } from './input.js';
import { aiUseItem } from './karts.js';
import { createRandom } from './random.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { autopilot, stageShot } from './shots.js';
import { EVENT_COUNT, EVENT_FINISH, EVENT_GO, EVENT_LAP, EVENT_PICKUP, EVENT_SPIN, createWorld } from './world.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

// A handle for playtests and debugging: the live state, never the game itself.
window.__game = {
  world,
  state: world.state,
  get screen() {
    return world.state.screen;
  },
  get player() {
    return world.player();
  },
  /** The autopilot's drive for this step, so a scripted playtest can press the same keys a player would. */
  autopilotHint() {
    return autopilot(world);
  },
  /** Whether the player's held item is worth using right now (the AI's own judgement). */
  itemHint() {
    return aiUseItem(world.player(), world.state);
  },
};

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.startRace();
    screen = SCREEN_COUNTDOWN;
    announce('3, 2, 1 — go!');
  }

  function endRace() {
    screen = SCREEN_OVER;
    const me = world.player();
    if (me.finished && me.position === 1) {
      if (!best || me.finishMs < best) {
        best = me.finishMs;
        saveBest(best);
      }
      audio.finish();
      announce(`You win! First place in ${me.finishMs} milliseconds.`);
    } else {
      announce(`Finished ${me.position} of 6.`);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startRace();
    else if ((actions & ACTION_ITEM || actions & ACTION_CONFIRM) && screen === SCREEN_PLAY) {
      // Space doubles as the item key while racing, as the HUD says.
      const spawned = world.usePlayerItem();
      if (spawned) {
        audio.boost();
        announce(spawned.type === 'boost' ? 'Turbo!' : `Used ${spawned.type}.`);
      }
    } else if (actions & ACTION_RESET && screen === SCREEN_PLAY) {
      world.resetPlayer();
      announce('Back on track.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function handleEvents(events) {
    if (events & EVENT_COUNT) audio.count(false);
    if (events & EVENT_GO) {
      audio.go();
      announce('Go!');
    }
    if (events & EVENT_PICKUP) audio.pickup();
    if (events & EVENT_SPIN) {
      audio.spin();
      announce('Spun out!');
    }
    if (events & EVENT_LAP) audio.lap();
    if (events & EVENT_FINISH) endRace();
  }

  function step() {
    const drive = input.drive();
    const events = world.step(STEP, drive);
    handleEvents(events);
    audio.engine(screen === SCREEN_PLAY ? Math.abs(world.player().speed) : 0, 400);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN) {
      if (screen === SCREEN_COUNTDOWN) {
        while (accumulator >= STEP) {
          const events = world.step(STEP, { throttle: 0, steer: 0, drift: false });
          handleEvents(events);
          accumulator -= STEP;
          if (world.state.screen === 'play') {
            screen = SCREEN_PLAY;
            break;
          }
        }
      } else {
        accumulator = 0;
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting karts race unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Cinder Circuit. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
