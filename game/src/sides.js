// Which goal each team attacks. Sides flip once at half-time, so every
// attacking/defending decision asks this module instead of hard-coding a team.

import { PITCH } from './config.js';

export function attacksRight(state, team) {
  const homeRight = state.homeAttacksRight !== false;
  return team === 'home' ? homeRight : !homeRight;
}

export function attackGoalX(state, team) {
  return attacksRight(state, team) ? PITCH.right : PITCH.left;
}

export function ownGoalX(state, team) {
  return attacksRight(state, team) ? PITCH.left : PITCH.right;
}

/** Mirror formation slots for the second half (or restore them at kickoff). */
export function setSides(state, flipped) {
  const mid = (PITCH.left + PITCH.right) / 2;
  for (const p of state.teams.home.concat(state.teams.away)) {
    p.homeX = flipped ? mid * 2 - p.baseHomeX : p.baseHomeX;
    p.homeY = p.baseHomeY;
  }
  state.homeAttacksRight = !flipped;
  for (const p of state.teams.home.concat(state.teams.away)) {
    p.facing = attacksRight(state, p.team) ? 0 : Math.PI;
  }
}

export function flipSides(state) {
  setSides(state, state.homeAttacksRight !== false);
}
