// GARUDA STREET CUP — every tuning number and colour in one place.
// The playfield is a fixed 1280x800 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 800 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Seconds of play per half: two halves of three minutes, the clock counting down. */
export const HALF_SECONDS = 180;

/** The pitch: x 60..1220, y 76..688. Scoreboard above, crowd strip below. */
export const PITCH = { x: 60, y: 76, width: 1160, height: 612 };
export const PITCH_CY = PITCH.y + PITCH.height / 2;

/** Goal mouth half-width and crossbar height (ball z under this counts as on goal). */
export const GOAL_HALF = 52;
export const CROSSBAR_Z = 34;
export const GOAL_DEPTH = 26;

/** Gravity on a ball in the air, px/s^2. */
export const GRAVITY = 640;

export const SCOREBOARD = { height: 56 };
export const CROWD = { y: 700, height: 100 };

export const TEAMS = {
  home: {
    key: 'home',
    name: 'GARUDA',
    full: 'Garuda Merah',
    shirt: '#d21f2b',
    shorts: '#ffffff',
    trim: '#ffd166',
    attack: 1, // attacks the right-hand goal
    names: ['Fajar', 'Bima', 'Raka', 'Dimas', 'Agus'],
  },
  away: {
    key: 'away',
    name: 'KOMODO',
    full: 'Komodo Biru',
    shirt: '#1d4ed8',
    shorts: '#f8fafc',
    trim: '#facc15',
    attack: -1, // attacks the left-hand goal
    names: ['Wayan', 'Putu', 'Kadek', 'Nyoman', 'Made'],
  },
};

/** Roles in kickoff order: goalkeeper, two defenders, midfielder, forward. */
export const ROLES = ['GK', 'DF', 'DF', 'MF', 'FW'];

/** Base speed of an outfield player, px/s; the keeper is a little slower. */
export const PLAYER = {
  radius: 13,
  speed: 168,
  keeperSpeed: 152,
  sprintMult: 1.35,
  tiredMult: 0.72,
  tiredBelow: 15,
  staminaMax: 100,
  staminaDrain: 26, // per second of sprinting
  staminaRegen: 15, // per second while not sprinting
  accel: 1400,
};

export const BALL = {
  radius: 7,
  friction: 300, // px/s^2 on a rolling ball
  passSpeed: 530,
  throughSpeed: 560,
  drivenSpeed: 830,
  chipSpeed: 500,
  chipVz: 210,
  placedSpeed: 640,
  collectRadius: 18,
  /** Seconds after a kick during which only the intended team can collect it. */
  graceSeconds: 0.4,
};

/** On-target chance per shot type; a miss goes wide or over the bar. */
export const SHOT = {
  driven: { onTarget: 0.78 },
  chip: { onTarget: 0.74 },
  placed: { onTarget: 0.9 },
};

/** The keeper's dive: reaction distance and dive speed, px/s. */
export const KEEPER = { diveSpeed: 330, reactDistance: 220, reactDelay: 0.18 };

export const PALETTE = {
  backdrop: '#0b1020',
  night: '#0d1530',
  grassA: '#2e8f3e',
  grassB: '#27913a',
  line: '#f4f6f0',
  board: '#12203f',
  boardText: '#ffd166',
  scoreboard: '#101828',
  scoreboardText: '#f8fafc',
  muted: '#94a3b8',
  ball: '#f8fafc',
  crowdA: '#f87171',
  crowdB: '#60a5fa',
  crowdC: '#facc15',
  crowdD: '#f8fafc',
  banner: '#ffd166',
  panel: '#101828',
  text: '#f8fafc',
  stamina: '#22c55e',
  staminaLow: '#ef4444',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'garuda-street-cup.best';
