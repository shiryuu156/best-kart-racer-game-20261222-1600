// Drawing only: the race state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. Flat shapes and canvas text; the track is stroked along its
// centreline, so the circuit's curves stay smooth at any zoom.

import { FIELD, FONT, LAPS, PALETTE, SHORTCUT, TRACK_HALF } from './config.js';
import { onShortcut } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const ITEM_NAMES = { boost: 'TURBO', shell: 'SHELL', oil: 'OIL', shield: 'SHIELD' };
const ITEM_COLORS = { boost: '#22d3ee', shell: '#22c55e', oil: '#1f2937', shield: '#a78bfa' };
const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

function fmtTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  // Seeded decoration: grass tufts and trees, placed once so they never flicker.
  const decor = [];
  {
    let seed = 1234567;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 90; i += 1) {
      decor.push({ x: rnd() * FIELD.width, y: rnd() * FIELD.height, r: 3 + rnd() * 9, tree: rnd() < 0.3 });
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function traceCentreline(track) {
    context.beginPath();
    context.moveTo(track.pts[0][0], track.pts[0][1]);
    for (let i = 1; i < track.pts.length; i += 1) context.lineTo(track.pts[i][0], track.pts[i][1]);
    context.closePath();
  }

  function drawGrass(state) {
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mown stripes across the infield.
    context.fillStyle = PALETTE.grassDark;
    for (let y = 0; y < FIELD.height; y += 96) context.fillRect(0, y, FIELD.width, 48);
    // Tufts and trees, kept off the asphalt.
    for (const d of decor) {
      if (onShortcut(d.x, d.y)) continue;
      if (d.tree) {
        context.fillStyle = '#1b5e20';
        context.beginPath();
        context.arc(d.x, d.y, d.r + 6, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#2e7d32';
        context.beginPath();
        context.arc(d.x - 2, d.y - 2, d.r + 4, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillStyle = PALETTE.grassLight;
        context.beginPath();
        context.arc(d.x, d.y, d.r * 0.4, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawTrack(state) {
    const track = state.track;
    drawGrass(state);
    // The shortcut's dirt strip, under the asphalt.
    context.fillStyle = PALETTE.dirt;
    context.fillRect(SHORTCUT.x - SHORTCUT.half, SHORTCUT.y1, SHORTCUT.half * 2, SHORTCUT.y0 - SHORTCUT.y1);
    context.fillStyle = PALETTE.dirtDark;
    for (let y = SHORTCUT.y1 + 12; y < SHORTCUT.y0; y += 28) {
      context.beginPath();
      context.moveTo(SHORTCUT.x - 8, y);
      context.lineTo(SHORTCUT.x + 8, y + 8);
      context.lineTo(SHORTCUT.x - 8, y + 16);
      context.closePath();
      context.fill();
    }
    // Kerbs: a wide red-white dashed stroke under the asphalt edge.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    traceCentreline(track);
    context.strokeStyle = PALETTE.kerbRed;
    context.lineWidth = TRACK_HALF * 2 + 14;
    context.setLineDash([26, 26]);
    context.stroke();
    traceCentreline(track);
    context.strokeStyle = PALETTE.kerbWhite;
    context.lineWidth = TRACK_HALF * 2 + 14;
    context.setLineDash([26, 26]);
    context.lineDashOffset = 26;
    context.stroke();
    context.setLineDash([]);
    // Asphalt, then its pale edge lines.
    traceCentreline(track);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK_HALF * 2;
    context.stroke();
    traceCentreline(track);
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = TRACK_HALF * 2 - 10;
    context.stroke();
    // Centre dashes down the straights.
    traceCentreline(track);
    context.strokeStyle = 'rgba(245,245,245,0.5)';
    context.lineWidth = 4;
    context.setLineDash([18, 30]);
    context.stroke();
    context.setLineDash([]);
    // Start/finish: a checkered band across the line.
    const start = track.pts[track.startIndex];
    const next = track.pts[(track.startIndex + 1) % track.count];
    const angle = Math.atan2(next[1] - start[1], next[0] - start[0]);
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const cell = 12;
    for (let i = -TRACK_HALF; i < TRACK_HALF; i += cell) {
      for (let j = -6; j < 6; j += cell) {
        const even = (Math.round(i / cell) + Math.round(j / cell)) % 2 === 0;
        context.fillStyle = even ? PALETTE.startLine : PALETTE.line;
        context.fillRect(start[0] + nx * i + Math.cos(angle) * j - cell / 2, start[1] + ny * i + Math.sin(angle) * j - cell / 2, cell, cell);
      }
    }
  }

  function drawPads(state) {
    for (const pad of state.pads) {
      context.save();
      context.translate(pad.x, pad.y);
      context.rotate(pad.angle);
      context.fillStyle = PALETTE.pad;
      context.fillRect(-26, -34, 52, 68);
      context.fillStyle = PALETTE.padEdge;
      for (let i = -1; i <= 1; i += 1) {
        context.beginPath();
        context.moveTo(-14 + i * 16, -20);
        context.lineTo(2 + i * 16, 0);
        context.lineTo(-14 + i * 16, 20);
        context.lineTo(2 + i * 16, 0);
        context.closePath();
        context.fill();
      }
      context.restore();
    }
  }

  function drawBoxes(state) {
    for (const box of state.boxes) {
      if (!box.active) continue;
      const bob = Math.sin(box.bob * 3) * 3;
      context.save();
      context.translate(box.x, box.y + bob);
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.beginPath();
      context.ellipse(0, 16 - bob, 16, 5, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.box;
      context.strokeStyle = PALETTE.boxEdge;
      context.lineWidth = 3;
      context.beginPath();
      context.roundRect(-15, -15, 30, 30, 7);
      context.fill();
      context.stroke();
      text('?', 0, 11, 22, '#3f3000', 'center', '800');
      context.restore();
    }
  }

  function drawOilAndShells(state) {
    for (const oil of state.oils) {
      context.fillStyle = PALETTE.oil;
      context.beginPath();
      context.ellipse(oil.x, oil.y, 22, 15, 0.4, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.25)';
      context.beginPath();
      context.ellipse(oil.x - 6, oil.y - 4, 7, 4, 0.4, 0, Math.PI * 2);
      context.fill();
    }
    for (const shell of state.shells) {
      context.fillStyle = PALETTE.shell;
      context.beginPath();
      context.arc(shell.x, shell.y, 12, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#14532d';
      context.beginPath();
      context.arc(shell.x, shell.y, 5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawKart(kart, isPlayer) {
    context.save();
    context.translate(kart.x, kart.y);
    // Boost flames behind the kart (length from the boost clock, so a staged
    // screenshot renders the same frame every time).
    if (kart.boostTime > 0) {
      const flame = 20 + ((kart.boostTime * 47) % 12);
      context.fillStyle = '#fb923c';
      context.beginPath();
      context.moveTo(-KART_LEN, -8);
      context.lineTo(-KART_LEN - flame, 0);
      context.lineTo(-KART_LEN, 8);
      context.closePath();
      context.fill();
    }
    context.rotate(kart.angle + (kart.spinTime > 0 ? kart.spinAngle : 0));
    // Shadow, body, nose and number.
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.roundRect(-KART_LEN / 2 + 2, -KART_WID / 2 + 3, KART_LEN, KART_WID, 7);
    context.fill();
    context.fillStyle = kart.color;
    context.beginPath();
    context.roundRect(-KART_LEN / 2, -KART_WID / 2, KART_LEN, KART_WID, 7);
    context.fill();
    context.fillStyle = kart.dark;
    context.fillRect(KART_LEN / 2 - 12, -KART_WID / 2 + 4, 10, KART_WID - 8);
    context.fillStyle = '#1f2937';
    context.beginPath();
    context.arc(2, 0, 7, 0, Math.PI * 2);
    context.fill();
    // Wheels.
    context.fillStyle = '#111827';
    context.fillRect(-KART_LEN / 2 + 2, -KART_WID / 2 - 4, 10, 6);
    context.fillRect(KART_LEN / 2 - 12, -KART_WID / 2 - 4, 10, 6);
    context.fillRect(-KART_LEN / 2 + 2, KART_WID / 2 - 2, 10, 6);
    context.fillRect(KART_LEN / 2 - 12, KART_WID / 2 - 2, 10, 6);
    context.restore();
    // Shield ring and the player's marker, unrotated.
    if (kart.shieldTime > 0) {
      context.strokeStyle = 'rgba(167,139,250,0.9)';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(kart.x, kart.y, 30, 0, Math.PI * 2);
      context.stroke();
    }
    if (isPlayer) {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.moveTo(kart.x, kart.y - 34);
      context.lineTo(kart.x - 8, kart.y - 46);
      context.lineTo(kart.x + 8, kart.y - 46);
      context.closePath();
      context.fill();
    }
    // Name tag above each kart.
    text(kart.name, kart.x, kart.y - 50, 13, '#ffffff', 'center', '700');
  }

  function drawHud(state) {
    const me = state.karts.find((k) => k.isPlayer);
    context.textBaseline = 'top';
    // Lap counter and race time, top left.
    text(`LAP ${Math.min(me.lap, LAPS)}/${LAPS}`, 24, 18, 34, PALETTE.text, 'left', '800');
    text(fmtTime(state.raceMs), 24, 58, 20, PALETTE.muted, 'left');
    if (state.bestLapMs) text(`Best lap ${fmtTime(state.bestLapMs)}`, 24, 82, 16, PALETTE.muted, 'left');
    // Position, top centre.
    text(ORDINAL[me.position - 1] || `${me.position}th`, FIELD.width / 2, 10, 44, PALETTE.gold, 'center', '800');
    text('of 6', FIELD.width / 2, 58, 18, PALETTE.muted, 'center');
    // Item slot, bottom left.
    context.fillStyle = 'rgba(23,28,38,0.85)';
    context.beginPath();
    context.roundRect(24, FIELD.height - 84, 76, 60, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    if (me.item) {
      context.fillStyle = ITEM_COLORS[me.item];
      context.beginPath();
      context.roundRect(34, FIELD.height - 74, 56, 40, 8);
      context.fill();
      text(ITEM_NAMES[me.item], 62, FIELD.height - 62, 13, '#111827', 'center', '800');
    } else {
      text('NO ITEM', 62, FIELD.height - 62, 12, PALETTE.muted, 'center');
    }
    text('Space / E: use item', 112, FIELD.height - 60, 14, PALETTE.muted, 'left');
    text('Shift: drift   R: reset', 112, FIELD.height - 40, 14, PALETTE.muted, 'left');
    // Speed bar, bottom centre.
    const ratio = Math.max(0, Math.min(1, me.speed / 400));
    context.fillStyle = 'rgba(23,28,38,0.85)';
    context.beginPath();
    context.roundRect(FIELD.width / 2 - 110, FIELD.height - 46, 220, 16, 8);
    context.fill();
    context.fillStyle = me.boostTime > 0 ? '#22d3ee' : '#84cc16';
    context.beginPath();
    context.roundRect(FIELD.width / 2 - 110, FIELD.height - 46, 220 * ratio, 16, 8);
    context.fill();
    text(`${Math.round(Math.abs(me.speed) * 0.55)} km/h`, FIELD.width / 2, FIELD.height - 78, 15, PALETTE.text, 'center', '700');
    // Minimap, top right: the circuit and six dots.
    const mapW = 190;
    const mapH = 106;
    const mapX = FIELD.width - mapW - 24;
    const mapY = 18;
    context.fillStyle = 'rgba(23,28,38,0.85)';
    context.beginPath();
    context.roundRect(mapX - 8, mapY - 8, mapW + 16, mapH + 16, 10);
    context.fill();
    context.save();
    context.translate(mapX, mapY);
    context.scale(mapW / FIELD.width, mapH / FIELD.height);
    context.beginPath();
    const pts = state.track.pts;
    context.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) context.lineTo(pts[i][0], pts[i][1]);
    context.closePath();
    context.strokeStyle = '#9aa3af';
    context.lineWidth = 10;
    context.stroke();
    for (const kart of state.karts) {
      context.fillStyle = kart.color;
      context.beginPath();
      context.arc(kart.x, kart.y, 13, 0, Math.PI * 2);
      context.fill();
      if (kart.isPlayer) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 4;
        context.stroke();
      }
    }
    context.restore();
    // Centre message (Final lap, lap callouts).
    if (state.messageTime > 0 && state.message) {
      context.textBaseline = 'alphabetic';
      text(state.message, FIELD.width / 2, 150, 40, PALETTE.gold, 'center', '800');
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(13,17,23,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, PANEL.width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, accent || PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center', '700');
  }

  /** Paint one frame: the circuit, then the karts, then the HUD or a panel. */
  function draw(state, screen, bestMs) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawTrack(state);
    drawPads(state);
    drawBoxes(state);
    drawOilAndShells(state);
    for (const kart of state.karts) drawKart(kart, kart.isPlayer);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Six karts. Three laps. One finish line.',
        'Items on the track, a dirt shortcut through the hairpin,',
        'and a drift boost for the brave. Start last — finish first.',
        bestMs ? `Best race ${fmtTime(bestMs)}` : 'No race yet — set the first time.',
        '',
        'Drive: ↑ ↓ ← → or W A S D    Drift: Shift    Item: Space or E',
        'Reset to track: R    Pause: P    Mute: M',
      ];
      drawPanel('CINDER CIRCUIT', lines, 'Press Space or click to race');
      return;
    }
    drawHud(state);
    if (screen === SCREEN_COUNTDOWN) {
      const n = Math.ceil(state.countdown);
      context.textBaseline = 'alphabetic';
      text(n > 0 ? String(n) : 'GO!', FIELD.width / 2, FIELD.height / 2 - 40, 120, n > 0 ? PALETTE.text : PALETTE.gold, 'center', '800');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The karts are waiting for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER && state.results) {
      const me = state.results.find((r) => r.isPlayer);
      const title = me.position === 1 ? 'YOU WIN!' : `${ORDINAL[me.position - 1].toUpperCase()} PLACE`;
      const lines = state.results.map((r) => `${ORDINAL[r.position - 1]}  ${r.name}${r.isPlayer ? '  (you)' : ''}   ${r.finished ? fmtTime(r.totalMs) : 'DNF'}`);
      lines.push('');
      lines.push(`Your time ${fmtTime(me.totalMs)}${state.bestLapMs ? `   Best lap ${fmtTime(state.bestLapMs)}` : ''}`);
      drawPanel(title, lines, 'Press Space or click to race again', me.position === 1 ? PALETTE.gold : PALETTE.text);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}

const KART_LEN = 44;
const KART_WID = 26;
