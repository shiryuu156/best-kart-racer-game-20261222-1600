// The circuit: a closed Catmull-Rom spline through the control points, sampled into
// a dense polyline, plus everything that reads it — nearest-point projection (how far
// along the lap a kart is), the start/finish line, the grid slots, the shortcut and
// the boost pads. Nothing here draws or knows about the race: it is pure geometry.

import { SHORTCUT, TRACK_CONTROL, TRACK_HALF } from './config.js';

/** Sample spacing along the spline, in pixels: dense enough that projection is smooth. */
const SAMPLE_STEP = 4;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function sampleSpline(control) {
  const points = [];
  const n = control.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s += 1) {
      points.push(catmullRom(p0, p1, p2, p3, s / steps));
    }
  }
  return points;
}

/**
 * Build the track from the control points: the sampled centreline, each sample's
 * cumulative distance along the lap, the total lap length, and the start/finish
 * sample (the one nearest x = 640 on the bottom straight).
 */
export function buildTrack() {
  const pts = sampleSpline(TRACK_CONTROL);
  const cum = new Float64Array(pts.length + 1);
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[pts.length];
  // Start/finish: the sample closest to (640, 620) on the bottom straight.
  let startIndex = 0;
  let best = Infinity;
  for (let i = 0; i < pts.length; i += 1) {
    const d = Math.hypot(pts[i][0] - 640, pts[i][1] - 620);
    if (d < best) {
      best = d;
      startIndex = i;
    }
  }
  // Distance of the start/finish line along the lap: lap progress is measured
  // from this line, not from the first sample.
  const startDist = cum[startIndex];
  return { pts, cum, length, startIndex, startDist, count: pts.length };
}

/** The point `distance` along the lap (wraps), and the heading there. */
export function pointAt(track, distance) {
  const d = ((distance % track.length) + track.length) % track.length;
  // Binary search the cumulative table.
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < d) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, track.count - 1);
  const a = track.pts[i];
  const b = track.pts[(i + 1) % track.count];
  const segLen = track.cum[i + 1] - track.cum[i] || 1;
  const t = (d - track.cum[i]) / segLen;
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
    index: i,
  };
}

/**
 * Project (x, y) onto the centreline: the nearest sample, its distance along the
 * lap, and the signed lateral offset (positive = left of the direction of travel).
 * `hint` is the last known sample index: the search starts in a window around it
 * and only falls back to a full scan when the kart is far from the line (a reset
 * or a teleport), which keeps this cheap at 60 steps a second.
 */
export function project(track, x, y, hint) {
  const pts = track.pts;
  const n = track.count;
  let bestIndex = hint | 0;
  let bestD2 = Infinity;
  const search = (from, to) => {
    for (let k = from; k <= to; k += 1) {
      const i = ((k % n) + n) % n;
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIndex = i;
      }
    }
  };
  const WINDOW = 90;
  search(hint - WINDOW, hint + WINDOW);
  // If the kart is nowhere near its last spot (reset, or the shortcut's jump),
  // scan the whole loop once.
  if (bestD2 > 220 * 220) {
    bestD2 = Infinity;
    search(0, n - 1);
  }
  const i = bestIndex;
  const a = pts[i];
  const b = pts[(i + 1) % n];
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const segLen2 = abx * abx + aby * aby || 1;
  let t = ((x - a[0]) * abx + (y - a[1]) * aby) / segLen2;
  t = Math.max(0, Math.min(1, t));
  const px = a[0] + abx * t;
  const py = a[1] + aby * t;
  const segLen = Math.sqrt(segLen2);
  const distance = track.cum[i] + t * segLen;
  // Lateral offset: cross product of the segment direction with the offset vector.
  const lateral = ((x - px) * -aby + (y - py) * abx) / segLen;
  return { index: i, distance, lateral, dist: Math.sqrt(bestD2), x: px, y: py };
}

/** True when (x, y) is on the shortcut dirt strip (between its ends, across it). */
export function onShortcut(x, y) {
  return Math.abs(x - SHORTCUT.x) <= SHORTCUT.half + 6 && y >= SHORTCUT.y1 - 6 && y <= SHORTCUT.y0 + 6;
}

/** True when (x, y) is on asphalt: within the track half-width, or on the shortcut. */
export function onTrack(track, x, y, hint) {
  const p = project(track, x, y, hint);
  return Math.abs(p.lateral) <= TRACK_HALF || onShortcut(x, y);
}

/**
 * The starting grid: 3 rows of 2, behind the start/finish line, the player last.
 * Returns [{x, y, angle}] in grid order (front row first).
 */
export function gridSlots(track) {
  const slots = [];
  // Rows 64 px apart: a kart is 48 px across, so the grid never starts overlapped.
  const rows = [64, 128, 192];
  const sides = [-34, 34];
  for (const back of rows) {
    for (const side of sides) {
      const p = pointAt(track, track.cum[track.startIndex] - back);
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      slots.push({ x: p.x + nx * side, y: p.y + ny * side, angle: p.angle });
    }
  }
  return slots;
}
