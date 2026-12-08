// Entity factories for players, ball, and team rosters.

import { PITCH, PLAYER, BALL, TEAM_HOME, TEAM_AWAY } from './config.js';

let nextId = 1;

export function createBall() {
  return {
    x: PITCH.midX,
    y: PITCH.midY,
    vx: 0,
    vy: 0,
    r: BALL.radius,
    loft: 0,      // visual height (0 = on ground)
    loftV: 0,
    curve: 0,     // sideways spin while airborne (swerve)
    owner: null,  // player id controlling (dribbling)
    lastTouchTeam: null,
    lastTouchPlayer: null,
    trail: [],    // recent positions for motion feel
  };
}

function makePlayer(team, role, homeX, homeY, isGK) {
  return {
    id: nextId++,
    team: team, // 'home' | 'away'
    role,
    isGK,
    name: role,
    x: homeX,
    y: homeY,
    vx: 0,
    vy: 0,
    r: PLAYER.radius,
    homeX,
    homeY,
    baseHomeX: homeX,
    baseHomeY: homeY,
    stamina: PLAYER.staminaMax,
    facing: team === 'home' ? 0 : Math.PI,
    kickCooldown: 0,
    aiThink: 0,
    aiTargetX: homeX,
    aiTargetY: homeY,
  };
}

// 5v5 formations. First-half shape: home on the left, away on the right.
// sides.js mirrors these slots when the teams change ends at half-time.
export function createTeams() {
  nextId = 1;
  const home = [];
  const away = [];

  // Home (left side) formation: GK, LB, RB, CM, ST
  const hx = PITCH.left;
  const hw = PITCH.right - PITCH.left;
  const hy = PITCH.top;
  const hh = PITCH.bottom - PITCH.top;
  const H = (fx, fy, role, gk=false) => home.push(makePlayer('home', role, hx + hw*fx, hy + hh*fy, gk));
  H(0.05, 0.50, 'GK', true);
  H(0.22, 0.25, 'LB');
  H(0.22, 0.75, 'RB');
  H(0.38, 0.50, 'CM');
  H(0.45, 0.35, 'ST');

  // Away (right side) mirrored
  const A = (fx, fy, role, gk=false) => away.push(makePlayer('away', role, hx + hw*fx, hy + hh*fy, gk));
  A(0.95, 0.50, 'GK', true);
  A(0.78, 0.25, 'RB');
  A(0.78, 0.75, 'LB');
  A(0.62, 0.50, 'CM');
  A(0.55, 0.65, 'ST');

  // set facing
  for (const p of home) p.facing = 0;
  for (const p of away) p.facing = Math.PI;

  return { home, away };
}

export function teamKit(teamName) {
  return teamName === 'home' ? TEAM_HOME : TEAM_AWAY;
}

export function allPlayers(state) {
  return state.teams.home.concat(state.teams.away);
}

export function playersOf(state, team) {
  return state.teams[team];
}

export function opponentOf(team) {
  return team === 'home' ? 'away' : 'home';
}

export function getPlayerById(state, id) {
  for (const p of allPlayers(state)) if (p.id === id) return p;
  return null;
}

export function resetPositions(state) {
  // Place players at their home positions for a kickoff
  const all = allPlayers(state);
  for (const p of all) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + 25);
    p.kickCooldown = 0;
  }
  const ball = state.ball;
  ball.x = PITCH.midX;
  ball.y = PITCH.midY;
  ball.vx = 0;
  ball.vy = 0;
  ball.loft = 0;
  ball.loftV = 0;
  ball.curve = 0;
  ball.owner = null;
  ball.trail.length = 0;
}
