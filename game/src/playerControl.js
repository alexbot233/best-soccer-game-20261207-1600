// Human player control: movement, sprint/stamina, ball dribbling, passing and shooting.

import { PITCH, PLAYER, BALL, SHOT } from './config.js';
import { clamp, dist, len, angleTo } from './math.js';
import { playersOf, opponentOf, getPlayerById } from './entities.js';
import { attachBallToPlayer, kickBall } from './ball.js';

export function updateControlledPlayer(state, input, dt, audio) {
  const p = getPlayerById(state, state.controlledId);
  if (!p) return;

  const move = input.moveAxis();
  const moving = move.x !== 0 || move.y !== 0;
  const sprinting = input.isSprinting() && p.stamina > PLAYER.staminaMinToSprint && moving;

  // Stamina: sprinting has a real cost, standing still recovers fastest.
  if (sprinting) {
    p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
  } else {
    const regen = moving ? PLAYER.staminaRegen * 0.55 : PLAYER.staminaRegen;
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + regen * dt);
  }

  // A tired sprinter loses a little top speed; full stamina gets the full burst.
  const fatigue = clamp(p.stamina / PLAYER.staminaMax, 0, 1);
  const sprintNow = PLAYER.sprintSpeed * (0.82 + 0.18 * fatigue);
  const speed = sprinting ? sprintNow : PLAYER.speed;
  p.vx = move.x * speed;
  p.vy = move.y * speed;
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Keep on pitch
  p.x = clamp(p.x, PITCH.left + p.r, PITCH.right - p.r);
  p.y = clamp(p.y, PITCH.top + p.r, PITCH.bottom - p.r);

  // Facing
  if (move.x !== 0 || move.y !== 0) {
    p.facing = Math.atan2(move.y, move.x);
  } else {
    // face ball when idle
    const b = state.ball;
    p.facing = angleTo(p.x, p.y, b.x, b.y);
  }

  // Ball control / dribble
  const ball = state.ball;
  if (ball.owner === p.id) {
    attachBallToPlayer(ball, p);
  } else if (!ball.owner && ball.loft < 10) {
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < PLAYER.controlRadius) {
      // take possession
      ball.owner = p.id;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      attachBallToPlayer(ball, p);
    }
  } else if (ball.owner && ball.owner !== p.id) {
    // can tackle loose-ish? only if very close and cooldown
    // (handled in ai/physics collisions simply by proximity steal chance)
  }

  // Shoot charging
  if (input.isShootHeld() && ball.owner === p.id) {
    state.shotCharge = clamp(state.shotCharge + dt * SHOT.chargeRate, 0, 1);
    state.chargingPlayerId = p.id;
  } else {
    // if released and we were charging, fire shot
    if (state.shotCharge > 0 && state.chargingPlayerId === p.id && ball.owner === p.id) {
      fireShot(state, p, audio);
    }
    // reset charge if not holding
    if (!input.isShootHeld()) {
      // only reset when this player was the charger or no owner
      if (state.chargingPlayerId === p.id || !ball.owner || ball.owner !== p.id) {
        state.shotCharge = 0;
        state.chargingPlayerId = null;
      }
    }
  }

  // Cooldown
  if (p.kickCooldown > 0) p.kickCooldown -= dt;
}

export function fireShot(state, player, audio) {
  const charge = clamp(state.shotCharge, 0, 1);
  // Aim toward the opponent goal, opening the angle slightly based on position.
  const goalX = player.team === 'home' ? PITCH.right : PITCH.left;
  const goalY = PITCH.midY + clamp((player.y - PITCH.midY) * 0.25, -45, 45);
  fireShotAt(state, player, goalX, goalY, charge, audio);
}

/** Shoot toward an explicit point (used by the charged kick and mouse click). */
export function fireShotAt(state, player, targetX, targetY, charge, audio) {
  const ball = state.ball;
  if (ball.owner !== player.id) {
    state.shotCharge = 0;
    state.chargingPlayerId = null;
    return false;
  }
  const power = Math.pow(clamp(charge, 0.08, 1), SHOT.powerCurve);
  const speed = BALL.shotSpeedMin + (BALL.shotSpeedMax - BALL.shotSpeedMin) * power;

  // Error grows with fatigue and with how hard the ball is struck.
  const fatigue = 1 - player.stamina / PLAYER.staminaMax;
  const spread = (Math.random() - 0.5) * (0.04 + fatigue * 0.07 + power * 0.035);
  const baseAngle = angleTo(player.x, player.y, targetX, targetY);
  const angle = baseAngle + spread;

  // Swerve comes from running across the strike: a real banana shot.
  const across = Math.cos(baseAngle) * player.vy - Math.sin(baseAngle) * player.vx;
  const curve = clamp(across / 240, -1, 1) * (140 + power * 420) * (Math.random() < 0.5 ? -1 : 1);

  const loft = SHOT.minLoft + power * (SHOT.maxLoft - SHOT.minLoft);
  kickBall(ball, angle, speed, loft, curve);
  ball.lastTouchTeam = player.team;
  ball.lastTouchPlayer = player.id;
  player.kickCooldown = 0.28;
  state.shotCharge = 0;
  state.chargingPlayerId = null;
  state.stats.shots[player.team] += 1;
  state.lastShooter = player.team;
  state.shotFlash = 0.2;
  if (audio) audio.kick(0.45 + power * 0.6);
  return true;
}

/** Pick the teammate a Space/C pass should go to (forward, open, clear lane). */
export function findBestPassTarget(state, passer, targetX = 0, targetY = 0, isClick = false) {
  const mates = playersOf(state, passer.team).filter(m => m.id !== passer.id);
  let targetPlayer = null;
  let bestScore = -Infinity;

  if (isClick) {
    // Pass toward the cursor: pick the mate nearest the click direction / point.
    for (const m of mates) {
      const dToCursor = dist(m.x, m.y, targetX, targetY);
      const dToPasser = dist(passer.x, passer.y, m.x, m.y);
      const score = -dToCursor - dToPasser * 0.15;
      if (score > bestScore) { bestScore = score; targetPlayer = m; }
    }
    return targetPlayer;
  }

  const forwardDir = passer.team === 'home' ? 1 : -1;
  for (const m of mates) {
    const d = dist(passer.x, passer.y, m.x, m.y);
    if (d < 30 || d > 540) continue;
    const forward = (m.x - passer.x) * forwardDir;
    const openness = teammateOpenness(state, m);
    const lane = passingLaneClear(state, passer, m);
    // Reward shaping a move: forward, open, clear lane, not a crowded sideways hop.
    const score = forward * 0.95 + openness * 150 + lane * 95 - Math.abs(m.y - passer.y) * 0.16 - d * 0.13;
    if (score > bestScore) { bestScore = score; targetPlayer = m; }
  }
  if (!targetPlayer) {
    let nd = Infinity;
    for (const m of mates) { const d = dist(passer.x, passer.y, m.x, m.y); if (d < nd) { nd = d; targetPlayer = m; } }
  }
  return targetPlayer;
}

/** Nearest teammate to an arbitrary point, used by click-to-pass. */
export function nearestTeammateToPoint(state, passer, x, y, maxDist = 999) {
  let best = null;
  let bestD = maxDist;
  for (const m of playersOf(state, passer.team)) {
    if (m.id === passer.id) continue;
    const d = dist(m.x, m.y, x, y);
    if (d < bestD) { bestD = d; best = m; }
  }
  return best;
}

export function tryPass(state, passer, targetX, targetY, audio, isClick = false) {
  const ball = state.ball;
  if (ball.owner !== passer.id) return false;
  if (passer.kickCooldown > 0) return false;

  const targetPlayer = findBestPassTarget(state, passer, targetX, targetY, isClick);
  if (!targetPlayer) return false;

  // Lead pass: iterate the intercept once so the ball meets a runner in stride.
  const d0 = dist(passer.x, passer.y, targetPlayer.x, targetPlayer.y);
  const passSpeed = clamp(d0 * 1.85, 270, BALL.passSpeed + 130);
  let tx = targetPlayer.x;
  let ty = targetPlayer.y;
  for (let i = 0; i < 2; i++) {
    const d = dist(passer.x, passer.y, tx, ty);
    const leadTime = clamp(d / Math.max(220, passSpeed), 0.03, 0.6);
    const leadScale = 0.8 + clamp(len(targetPlayer.vx, targetPlayer.vy) / 220, 0, 0.4);
    tx = targetPlayer.x + targetPlayer.vx * leadTime * leadScale;
    ty = targetPlayer.y + targetPlayer.vy * leadTime * leadScale;
  }
  tx = clamp(tx, PITCH.left + 12, PITCH.right - 12);
  ty = clamp(ty, PITCH.top + 12, PITCH.bottom - 12);
  const angle = angleTo(passer.x, passer.y, tx, ty);
  kickBall(ball, angle, passSpeed, 0);
  ball.lastTouchTeam = passer.team;
  ball.lastTouchPlayer = passer.id;
  passer.kickCooldown = 0.2;
  state.lastPasser = passer.id;
  state.passFlash = 0.2;
  if (state.match?.stats?.passes?.[passer.team] !== undefined) {
    state.match.stats.passes[passer.team] += 1;
  }
  if (audio) audio.kick(0.35);
  return true;
}

function teammateOpenness(state, player) {
  // higher = more open (fewer opponents nearby)
  let pressure = 0;
  const opps = playersOf(state, opponentOf(player.team));
  for (const o of opps) {
    const d = dist(player.x, player.y, o.x, o.y);
    if (d < 140) pressure += (140 - d) / 140;
  }
  return 1 - clamp(pressure / 2, 0, 1);
}

function passingLaneClear(state, passer, mate) {
  // 1 = clear lane, 0 = blocked by nearby opponent
  const opps = playersOf(state, opponentOf(passer.team));
  const dx = mate.x - passer.x;
  const dy = mate.y - passer.y;
  const d = Math.hypot(dx, dy) || 1;
  let block = 0;
  for (const o of opps) {
    const t = clamp(((o.x - passer.x) * dx + (o.y - passer.y) * dy) / (d * d), 0, 1);
    const px = passer.x + dx * t;
    const py = passer.y + dy * t;
    const pd = dist(o.x, o.y, px, py);
    if (pd < 28) block += (28 - pd) / 28;
  }
  return 1 - clamp(block, 0, 1);
}

export function switchToNearest(state, team, x, y) {
  const ball = state.ball;
  let best = null;
  let bestD = Infinity;
  for (const p of playersOf(state, team)) {
    if (p.isGK) continue;
    // prefer nearest to ball, but if click is far use click position
    const dBall = dist(p.x, p.y, ball.x, ball.y);
    const dClick = dist(p.x, p.y, x, y);
    const d = dBall * 0.7 + dClick * 0.3;
    if (d < bestD) { bestD = d; best = p; }
  }
  if (!best) {
    // fallback include GK
    for (const p of playersOf(state, team)) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
  }
  if (best) state.controlledId = best.id;
}

export function autoSwitchControlled(state) {
  // Auto-select human-team player nearest to ball (when not dribbling)
  const ball = state.ball;
  const team = state.humanTeam;
  const controlled = getPlayerById(state, state.controlledId);
  if (controlled && ball.owner === controlled.id) return; // keep dribbler
  // if ball is moving fast toward someone, maybe switch
  let best = null;
  let bestD = Infinity;
  for (const p of playersOf(state, team)) {
    if (p.isGK) {
      // only select GK if ball is very close to own goal area
      const defLeft = team === 'home';
      const gx = defLeft ? PITCH.left : PITCH.right;
      const nearGoal = dist(ball.x, ball.y, gx, PITCH.midY) < 180;
      if (!nearGoal) continue;
    }
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  // don't switch too frantically; only if clearly better
  if (!best) return;
  if (!controlled || controlled.team !== team) { state.controlledId = best.id; return; }
  const currentD = dist(controlled.x, controlled.y, ball.x, ball.y);
  if (best.id !== controlled.id && bestD < currentD - 40) {
    state.controlledId = best.id;
  }
  // Also ensure we never control GK when ball is far
  if (controlled && controlled.isGK) {
    const defLeft = team === 'home';
    const gx = defLeft ? PITCH.left : PITCH.right;
    if (dist(ball.x, ball.y, gx, PITCH.midY) > 220) {
      const fieldBest = playersOf(state, team).filter(p=>!p.isGK).sort((a,b)=>dist(a.x,a.y,ball.x,ball.y)-dist(b.x,b.y,ball.x,ball.y))[0];
      if (fieldBest) state.controlledId = fieldBest.id;
    }
  }
}
