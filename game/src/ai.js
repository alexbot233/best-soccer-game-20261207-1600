// AI for outfield players and goalkeepers.
// Handles formation positioning, chasing, pressing, passing and shooting decisions.

import { PITCH, PLAYER, BALL } from './config.js';
import { clamp, dist, len, norm, angleTo } from './math.js';
import { playersOf, opponentOf, getPlayerById } from './entities.js';
import { attachBallToPlayer, kickBall } from './ball.js';
import { tryPass } from './playerControl.js';

export function updateAI(state, dt, audio) {
  const ball = state.ball;
  const teams = ['home', 'away'];

  for (const team of teams) {
    for (const p of playersOf(state, team)) {
      if (p.id === state.controlledId) continue; // human controls this one
      if (p.isGK) {
        updateGoalkeeper(state, p, dt);
      } else {
        updateOutfieldAI(state, p, dt, audio);
      }
      // dribble if owner
      if (ball.owner === p.id) {
        attachBallToPlayer(ball, p);
      }
    }
  }
}

function updateGoalkeeper(state, gk, dt) {
  const ball = state.ball;
  const defLeft = gk.team === 'home';
  const goalX = defLeft ? PITCH.left + 18 : PITCH.right - 18;
  const goalY = PITCH.midY;

  // Track ball y but stay near goal line
  const targetY = clamp(ball.y, PITCH.goalTop + 18, PITCH.goalBottom - 18);
  const targetX = goalX + (defLeft ? clamp((ball.x - PITCH.left) * 0.08, 0, 40) : -clamp((PITCH.right - ball.x) * 0.08, 0, 40));

  moveToward(gk, targetX, targetY, PLAYER.aiSpeed * 0.95, dt);
  gk.facing = angleTo(gk.x, gk.y, ball.x, ball.y);

  // If ball close, grab it / clear it
  const d = dist(gk.x, gk.y, ball.x, ball.y);
  if (d < PLAYER.controlRadius + 5 && ball.loft < 20) {
    if (!ball.owner) {
      ball.owner = gk.id;
      ball.lastTouchTeam = gk.team;
      ball.lastTouchPlayer = gk.id;
      attachBallToPlayer(ball, gk);
      gk.kickCooldown = 0.35;
    }
  }
  if (ball.owner === gk.id) {
    gk.kickCooldown -= dt;
    if (gk.kickCooldown <= 0) {
      // Clear/pass to a teammate
      const mates = playersOf(state, gk.team).filter(m => !m.isGK);
      let best = null;
      let bestD = Infinity;
      for (const m of mates) {
        const dd = dist(gk.x, gk.y, m.x, m.y);
        const forward = gk.team === 'home' ? m.x : (PITCH.right - m.x);
        const score = dd - forward * 0.2;
        if (score < bestD) { bestD = score; best = m; }
      }
      if (best) {
        const angle = angleTo(gk.x, gk.y, best.x, best.y);
        kickBall(ball, angle, 480, 6);
        ball.lastTouchTeam = gk.team;
        ball.lastTouchPlayer = gk.id;
        gk.kickCooldown = 0.5;
      } else {
        const angle = gk.team === 'home' ? -0.3 : Math.PI + 0.3;
        kickBall(ball, angle, 500, 8);
        ball.lastTouchTeam = gk.team;
        ball.lastTouchPlayer = gk.id;
        gk.kickCooldown = 0.5;
      }
    }
  }
}

function updateOutfieldAI(state, p, dt, audio) {
  const ball = state.ball;
  const team = p.team;
  const opp = opponentOf(team);
  const attackingRight = team === 'home';
  const goalX = attackingRight ? PITCH.right : PITCH.left;
  const ownGoalX = attackingRight ? PITCH.left : PITCH.right;

  p.kickCooldown = Math.max(0, p.kickCooldown - dt);
  p.aiThink -= dt;

  const hasBall = ball.owner === p.id;
  const teamHasBall = ball.owner && getPlayerById(state, ball.owner)?.team === team;
  const oppHasBall = ball.owner && getPlayerById(state, ball.owner)?.team === opp;
  const ballDist = dist(p.x, p.y, ball.x, ball.y);

  // Teams lift the tempo as the match wears on, so the second half presses harder.
  const tempo = 1 + (state.match.half - 1) * 0.08;

  // Determine role behavior
  let targetX = p.homeX;
  let targetY = p.homeY;
  let speed = PLAYER.aiSpeed * (team === 'away' ? 0.96 : 1.0) * tempo;
  let sprint = false;

  // Shift formation based on ball position
  const ballShiftX = (ball.x - PITCH.midX) * 0.25;
  const ballShiftY = (ball.y - PITCH.midY) * 0.18;
  targetX = clamp(p.homeX + ballShiftX, PITCH.left + 40, PITCH.right - 40);
  targetY = clamp(p.homeY + ballShiftY, PITCH.top + 30, PITCH.bottom - 30);

    if (hasBall) {
    // Dribble toward goal or make decision
    const goalDist = dist(p.x, p.y, goalX, PITCH.midY);
    const toGoalAngle = angleTo(p.x, p.y, goalX, PITCH.midY + clamp((p.y - PITCH.midY) * 0.3, -50, 50));

    // Check pressure
    const pressure = nearestOpponentDist(state, p);

    if (goalDist < 165 && p.kickCooldown <= 0 && Math.random() < 0.78) {
      // Shoot!
      const charge = clamp(0.3 + (165 - goalDist) / 700 + Math.random() * 0.15, 0.24, 0.72);
      shootBall(state, p, charge, audio);
      return;
    }

    if (pressure < 85 && p.kickCooldown <= 0) {
      // Under pressure: pass
      if (tryAIPass(state, p, audio)) return;
    }

    // Occasionally pass even when not under huge pressure
    if (p.aiThink <= 0) {
      p.aiThink = 0.3 + Math.random() * 0.45;
      if (Math.random() < 0.07 && p.kickCooldown <= 0) {
        if (tryAIPass(state, p, audio)) return;
      }
      // Striker sometimes shoots from mid range
      if (goalDist < 260 && Math.random() < 0.004 && p.kickCooldown <= 0) {
        const charge = clamp(0.35 + Math.random() * 0.2, 0.3, 0.65);
        shootBall(state, p, charge, audio);
        return;
      }
    }

    // Dribble toward goal, but avoid bunching center
    const evade = evadeVector(state, p);
    const desiredX = Math.cos(toGoalAngle) * 1.0 + evade.x * 0.8;
    const desiredY = Math.sin(toGoalAngle) * 1.0 + evade.y * 0.8;
    const n = norm(desiredX, desiredY);
    targetX = p.x + n.x * 80;
    targetY = p.y + n.y * 80;
    speed = PLAYER.aiSpeed * 0.95;
    sprint = pressure < 90 && p.stamina > 20;
  } else if (!ball.owner) {
    // Loose ball: closest player on team chases, others hold shape
    const myRank = chaseRank(state, p);
    if (myRank === 0) {
      targetX = ball.x;
      targetY = ball.y;
      speed = PLAYER.aiSpeed * 1.05;
      sprint = ballDist > 180;
    } else if (myRank === 1 && ballDist < 300) {
      // support: move toward ball but also cover
      targetX = (ball.x + targetX) / 2;
      targetY = (ball.y + targetY) / 2;
      speed = PLAYER.aiSpeed;
    }
    // If ball is very close, try to take it
    if (ballDist < PLAYER.controlRadius && ball.loft < 10) {
      ball.owner = p.id;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      attachBallToPlayer(ball, p);
    }
    } else if (oppHasBall) {
    // Defend: press if closest, otherwise mark/hold shape
    const myRank = pressRank(state, p);
    const carrier = getPlayerById(state, ball.owner);
    if (myRank === 0) {
      // press ball carrier aggressively
      if (carrier) {
        targetX = carrier.x + (ball.x - carrier.x) * 0.2;
        targetY = carrier.y + (ball.y - carrier.y) * 0.2;
      } else {
        targetX = ball.x; targetY = ball.y;
      }
      speed = PLAYER.aiSprintSpeed * 1.0;
      sprint = ballDist < 320 && p.stamina > 15;
      // Attempt tackle
      if (carrier && ballDist < PLAYER.controlRadius + 7 && Math.random() < 0.018) {
        // steal
        ball.owner = p.id;
        ball.lastTouchTeam = p.team;
        ball.lastTouchPlayer = p.id;
        attachBallToPlayer(ball, p);
        p.kickCooldown = 0.3;
        state.match.tickerCurrent = pickLine(state, 'tackle');
        state.match.tickerTimer = 1.8;
      }
    } else if (myRank === 1) {
      // cover passing lane / support press
      if (carrier) {
        targetX = (carrier.x + targetX) * 0.5;
        targetY = (carrier.y + targetY) * 0.5;
      } else {
        targetX = (targetX + ball.x) * 0.45 + p.homeX * 0.1;
        targetY = (targetY + ball.y) * 0.45 + p.homeY * 0.1;
      }
      speed = PLAYER.aiSpeed * 0.96;
      sprint = ballDist < 220 && p.stamina > 25;
    } else {
      // Hold shape, but pick up the nearest attacker so the press has a second man.
      const mark = nearestOpponent(state, p);
      const defShift = attackingRight ? -34 : 34;
      if (mark) {
        targetX = clamp((targetX + mark.x) * 0.5 + defShift, PITCH.left + 40, PITCH.right - 40);
        targetY = clamp((targetY + mark.y) * 0.5, PITCH.top + 35, PITCH.bottom - 35);
      } else {
        targetX = clamp(targetX + defShift, PITCH.left + 40, PITCH.right - 40);
        targetY = clamp(targetY + (ball.y - PITCH.midY) * 0.08, PITCH.top + 35, PITCH.bottom - 35);
      }
    }
  } else if (teamHasBall) {
    // Support attack: make run forward
    const forward = attackingRight ? 70 : -70;
    if (p.role === 'ST') {
      targetX = clamp(targetX + forward, PITCH.left + 60, PITCH.right - 60);
      // make run toward space if ball is in midfield
      if ((attackingRight && ball.x > PITCH.midX - 100) || (!attackingRight && ball.x < PITCH.midX + 100)) {
        targetY = clamp(p.homeY + (p.y < PITCH.midY ? -30 : 30), PITCH.top + 50, PITCH.bottom - 50);
      }
    } else if (p.role === 'CM') {
      targetX = clamp(targetX + forward * 0.4, PITCH.left + 60, PITCH.right - 60);
    }
    // spread away from ball carrier a bit
    const carrier = getPlayerById(state, ball.owner);
    if (carrier) {
      const away = dist(p.x, p.y, carrier.x, carrier.y);
      if (away < 80) {
        const a = angleTo(carrier.x, carrier.y, p.x, p.y);
        targetX += Math.cos(a) * 40;
        targetY += Math.sin(a) * 40;
      }
    }
  }

  // Stamina
  if (sprint && p.stamina > 10) {
    p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt * 0.7);
    speed = Math.max(speed, PLAYER.aiSprintSpeed * 0.9);
  } else {
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt * 0.8);
    sprint = false;
  }

  moveToward(p, clamp(targetX, PITCH.left + p.r, PITCH.right - p.r), clamp(targetY, PITCH.top + p.r, PITCH.bottom - p.r), speed, dt);

  // Face ball or movement
  if (hasBall) {
    const goalX2 = attackingRight ? PITCH.right : PITCH.left;
    p.facing = angleTo(p.x, p.y, goalX2, PITCH.midY);
  } else {
    p.facing = angleTo(p.x, p.y, ball.x, ball.y);
  }
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) { p.vx = 0; p.vy = 0; return; }
  const step = Math.min(d, speed * dt);
  p.vx = (dx / d) * speed;
  p.vy = (dy / d) * speed;
  p.x += (dx / d) * step;
  p.y += (dy / d) * step;
}

function nearestOpponentDist(state, p) {
  let best = Infinity;
  for (const o of playersOf(state, opponentOf(p.team))) {
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < best) best = d;
  }
  return best;
}

function nearestOpponent(state, p) {
  let best = null;
  let bestD = Infinity;
  for (const o of playersOf(state, opponentOf(p.team))) {
    if (o.isGK) continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

// Rank among the AI outfielders only. If the human-controlled player is nearest
// and idle, an AI teammate still takes responsibility for the ball.
function teamRank(state, p) {
  const ball = state.ball;
  const mates = playersOf(state, p.team).filter(m => !m.isGK && m.id !== state.controlledId);
  if (mates.length === 0) return 0;
  const sorted = mates.slice().sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  return sorted.findIndex(m => m.id === p.id);
}

function chaseRank(state, p) {
  return teamRank(state, p);
}

function pressRank(state, p) {
  return teamRank(state, p);
}

function evadeVector(state, p) {
  let x = 0, y = 0;
  for (const o of playersOf(state, opponentOf(p.team))) {
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < 90 && d > 0.001) {
      const w = (90 - d) / 90;
      x += ((p.x - o.x) / d) * w;
      y += ((p.y - o.y) / d) * w;
    }
  }
  // also avoid pitch edges
  if (p.y < PITCH.top + 60) y += 0.5;
  if (p.y > PITCH.bottom - 60) y -= 0.5;
  return { x, y };
}

function laneClear(state, passer, mate) {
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
    if (pd < 26) block += (26 - pd) / 26;
  }
  return 1 - clamp(block, 0, 1);
}

function tryAIPass(state, p, audio) {
  // simple pass choice: find open teammate ahead or sideways
  const mates = playersOf(state, p.team).filter(m => m.id !== p.id && !m.isGK);
  const forwardDir = p.team === 'home' ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const d = dist(p.x, p.y, m.x, m.y);
    if (d < 40 || d > 440) continue;
    const forward = (m.x - p.x) * forwardDir;
    const pressure = nearestOpponentDist(state, m);
    const lane = laneClear(state, p, m);
    const score = forward * 0.7 + pressure * 1.1 + lane * 70 - d * 0.18;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  if (!best) return false;
  // ensure not passing backward into danger too often
  const ball = state.ball;
  const lead = clamp(dist(p.x, p.y, best.x, best.y) / BALL.passSpeed, 0.05, 0.45);
  const tx = best.x + best.vx * lead * 0.7;
  const ty = best.y + best.vy * lead * 0.7;
  const angle = angleTo(p.x, p.y, tx, ty);
  const d = dist(p.x, p.y, tx, ty);
  const speed = clamp(d * 1.95, 270, 540);
  kickBall(ball, angle, speed, 0);
  ball.lastTouchTeam = p.team;
  ball.lastTouchPlayer = p.id;
  p.kickCooldown = 0.32;
  if (audio) audio.kick(0.35);
  return true;
}

function shootBall(state, p, charge, audio) {
  const ball = state.ball;
  const goalX = p.team === 'home' ? PITCH.right : PITCH.left;
  const goalY = PITCH.midY + clamp((p.y - PITCH.midY) * 0.25 + (Math.random()-0.5)*140, -95, 95);
  const inaccuracy = p.team === 'away' ? 0.42 : 0.28;
  const angle = angleTo(p.x, p.y, goalX, goalY) + (Math.random() - 0.5) * inaccuracy;
  const speed = BALL.shotSpeedMin + (BALL.shotSpeedMax - BALL.shotSpeedMin) * charge * 0.8;
  kickBall(ball, angle, speed, 4 + charge * 10);
  ball.lastTouchTeam = p.team;
  ball.lastTouchPlayer = p.id;
  p.kickCooldown = 0.75;
  state.stats.shots[p.team] += 1;
  state.lastShooter = p.team;
  state.shotFlash = 0.15;
  if (audio) audio.kick(0.6 + charge * 0.4);
}

function pickLine(state, kind) {
  const lines = {
    tackle: ['Sapuan bersih!', 'Direbut! Duel sengit di tengah.', 'Bola direbut, cepat!'],
  };
  const arr = lines[kind] || ['Main bagus!'];
  return arr[Math.floor(Math.random() * arr.length)];
}
