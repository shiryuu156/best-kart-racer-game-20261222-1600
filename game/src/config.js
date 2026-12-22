// Cinder Circuit — every tuning number, colour and the track shape in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race. */
export const LAPS = 3;

/** Half the drivable width of the track, in pixels. */
export const TRACK_HALF = 75;

/**
 * The circuit's centreline, as control points for a closed Catmull-Rom spline.
 * Clockwise from the bottom straight; the start/finish line sits on the bottom
 * straight at x = 640. The loop has a hairpin (bottom right), an S-curve (top
 * right), a sweeper (top left) and a chicane (left side).
 */
export const TRACK_CONTROL = [
  [240, 620], [640, 620], [980, 620], [1100, 600],
  [1160, 520], [1140, 440], [1040, 410], [960, 380],
  [940, 300], [1010, 230], [960, 160], [800, 125],
  [600, 125], [430, 140], [300, 190], [215, 280],
  [200, 380], [250, 450], [190, 520], [230, 590],
];

/**
 * The shortcut: a dirt cut that slices the hairpin. Its ends join the bottom
 * straight (south) and the return leg (north); driving it is shorter than the
 * loop around the hairpin, but it is narrower and slower than asphalt.
 */
export const SHORTCUT = { x: 1030, y0: 600, y1: 440, half: 34 };

/** Boost pads on the track: {progress fraction along the lap, lateral offset}. */
export const BOOST_PADS = [
  { at: 0.03, lateral: 0 },
  { at: 0.52, lateral: -30 },
];

/** Item boxes: progress fractions along the lap, alternating sides. */
export const ITEM_BOX_AT = [0.08, 0.2, 0.33, 0.45, 0.58, 0.7, 0.82, 0.93];

export const KART = {
  radius: 24,
  accel: 300,
  brake: 420,
  reverseMax: 130,
  topSpeed: 385,
  offTrackMax: 150,
  drag: 0.35,
  turn: 2.9,
  driftTurn: 4.6,
  driftMin: 0.6,
  driftBoost: 0.9,
  spinTime: 1.2,
};

export const ITEM = {
  boostTime: 1.5,
  boostMult: 1.5,
  shellSpeed: 720,
  shellLife: 3.0,
  shellRange: 950,
  oilLife: 12,
  shieldTime: 8,
  boxRespawn: 4,
  pickupRadius: 44,
};

/** The six racers. The player starts last on the grid, so every race is a comeback. */
export const RACERS = [
  { name: 'Ember', color: '#ff5a3c', dark: '#c22e14', isPlayer: true },
  { name: 'Pip', color: '#2dd4bf', dark: '#0f766e', isPlayer: false },
  { name: 'Moss', color: '#84cc16', dark: '#4d7c0f', isPlayer: false },
  { name: 'Juno', color: '#c084fc', dark: '#7e22ce', isPlayer: false },
  { name: 'Rex', color: '#60a5fa', dark: '#1d4ed8', isPlayer: false },
  { name: 'Zed', color: '#facc15', dark: '#a16207', isPlayer: false },
];

/** AI skill: top speed factor and steering lookahead, per racer index (seeded jitter added). */
export const AI_SKILL = [1.0, 0.94, 0.97, 0.92, 0.96, 0.9];

export const PALETTE = {
  backdrop: '#0d1117',
  grass: '#2e7d32',
  grassDark: '#27692b',
  grassLight: '#35853a',
  dirt: '#8a6d3b',
  dirtDark: '#755c31',
  asphalt: '#3a3f47',
  asphaltEdge: '#565d68',
  kerbRed: '#d43d2a',
  kerbWhite: '#f2f2f2',
  line: '#f5f5f5',
  startLine: '#111111',
  pad: '#22d3ee',
  padEdge: '#0e7490',
  box: '#facc15',
  boxEdge: '#a16207',
  oil: '#141414',
  shell: '#22c55e',
  text: '#f4f6f8',
  muted: '#9aa3af',
  panel: '#171c26',
  panelEdge: '#2b3242',
  gold: '#facc15',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best race time is kept between visits (this browser only). */
export const BEST_KEY = 'cinder-circuit.best-ms';
