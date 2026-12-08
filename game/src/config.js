// Central tuning and constants for Sepak Tangkis League.
// All gameplay numbers live here so other modules stay focused on behavior.

export const W = 1280;
export const H = 720;

export const PITCH = {
  // Playable grass bounds (inside the touchlines)
  left: 90,
  right: 1190,
  top: 70,
  bottom: 650,
  midX: 640,
  midY: 360,
  // Goal mouth (y range) and depth
  goalTop: 285,
  goalBottom: 435,
  goalDepth: 28,
  // Markings
  centerCircleR: 78,
  penaltyBoxW: 150,
  penaltyBoxH: 260,
  goalBoxW: 55,
  goalBoxH: 120,
  penaltySpotX: 210, // distance from goal line
};

export const COLORS = {
  grassDark: '#2f7d32',
  grassLight: '#3a8f3e',
  stripe: 'rgba(255,255,255,0.035)',
  line: '#eef7ee',
  lineDim: 'rgba(238,247,238,0.75)',
  goalFrame: '#f2f2f2',
  net: 'rgba(255,255,255,0.35)',
  shadow: 'rgba(0,0,0,0.22)',
  text: '#f6fbf6',
  muted: '#d4e6d4',
  panel: 'rgba(10, 28, 12, 0.78)',
  panelSolid: '#132913',
  gold: '#f4d35e',
  accent: '#ff7043',
};

export const TEAM_HOME = {
  name: 'RW 04 MERAH',
  short: 'RW4',
  // Kampung red shirts, white shorts
  shirt: '#d93a2b',
  shirt2: '#b52a1f',
  shorts: '#f3f3f3',
  socks: '#d93a2b',
  keeper: '#f2c230',
  keeper2: '#d9a920',
  skin: '#c58c5a',
};

export const TEAM_AWAY = {
  name: 'RT 07 BIRU',
  short: 'RT7',
  shirt: '#2a7bd9',
  shirt2: '#1f5fb5',
  shorts: '#f3f3f3',
  socks: '#2a7bd9',
  keeper: '#53d47a',
  keeper2: '#3ab861',
  skin: '#b07a4a',
};

export const MATCH = {
  // 2x90 "match minutes" compressed to ~3 real minutes total (90s per half)
  halfSeconds: 90,
  minutesPerHalf: 45,
  kickoffDelay: 1.2,
  goalPause: 2.2,
  halftimePause: 2.5,
};

export const PLAYER = {
  radius: 14,
  speed: 178,
  sprintSpeed: 252,
  aiSpeed: 154,
  aiSprintSpeed: 224,
  staminaMax: 100,
  staminaDrain: 17,   // per second while sprinting (enough to matter, not punitive)
  staminaRegen: 20,   // per second while not sprinting
  staminaMinToSprint: 10,
  controlRadius: 22,  // how close to control ball
  pickRadius: 120,    // auto-switch proximity
};

export const BALL = {
  radius: 8,
  friction: 0.987,
  groundFriction: 0.992,
  maxSpeed: 780,
  passSpeed: 470,      // crisp ground pass that travels but can be received
  shotSpeedMin: 360,
  shotSpeedMax: 930,
  loftDecay: 0.948,    // airborne drag (slightly lighter so lofted shots carry)
  bounce: 0.58,
};

export const SHOT = {
  chargeRate: 0.92,   // full charge in ~1.1s (readable windup)
  powerCurve: 1.6,    // low charge is a placed shot, full charge explodes
  minLoft: 1.5,
  maxLoft: 17,
};

export const CROWD = {
  // Original kampung stand shirts, all drawn in code.
  shirts: ['#e05a4a', '#4d7fd6', '#f2c94c', '#f4f1d6', '#63d471', '#ff9ad5', '#c58c5a'],
  stand: '#16301a',
  standStep: '#1d3d21',
};

export const PHYSICS = {
  step: 1 / 60,
};

export const AD_BOARDS = [
  'WARUNG SARI RASA',
  'TOKO BERKAH JAYA',
  'ES TEH MANTAP',
  'BENGKEL PAK JOKO',
  'CUCI MOTOR 88',
  'KOPI KAMPUNG',
  'AYAM GEPREK JUARA',
  'SAYUR SEGAR IBU',
];
