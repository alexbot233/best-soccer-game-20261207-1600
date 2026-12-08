// Team AI for Sepak Tangkis League.
// Handles formation shape, off-ball runs, pressing/containment, GK positioning,
// stamina-aware sprinting, and pass/shoot decisions for non-controlled players.

import { PITCH, PLAYER, BALL } from './config.js';
import { clamp, dist, len, norm, angleTo } from './math.js';
import { playersOf, opponentOf, getPlayerById } from './entities.js';
import { attachBallToPlayer, kickBall } from './ball.js';
import { attacksRight, attackGoalX, ownGoalX } from './sides.js';

export function updateAI(state, dt, audio) {
  const teams = ['home', 'away'];
  for (const team of teams) {
    for (const p of playersOf(state, team)) {
      if (p.id === state.controlledId) continue; // human controls this one
      if (p.isGK) updateGoalkeeper(state, p, dt, audio);
      else updateOutfieldAI(state, p, dt, audio);
      // Keep dribbled ball attached to the owner.
      if (state.ball.owner === p.id) attachBallToPlayer(state.ball, p);
    }
  }
}

// ---------------------- Goalkeeper ----------------------

function updateGoalkeeper(state, gk, dt, audio) {
  const ball = state.ball;
  const defRight = attacksRight(state, gk.team) === false; // defends right goal
  const goalX = ownGoalX(state, gk.team);
  const sign = goalX < PITCH.midX ? 1 : -1; // inward direction from goal line

  // Narrow the angle: sit between ball and goal center, but don't wander far out.
  const ballToGoal = clamp(Math.abs(ball.x - goalX) / 420, 0, 1);
  const homeX = goalX + sign * (12 + (1 - ballToGoal) * 26);
  const lateral = clamp((ball.y - PITCH.midY) * 0.42, -62, 62);
  const panic = dist(ball.x, ball.y, goalX, PITCH.midY) < 170 ? (ball.y - PITCH.midY) * 0.18 : 0;
  const targetY = clamp(PITCH.midY + lateral + panic, PITCH.goalTop + 18, PITCH.goalBottom - 18);
  const targetX = clamp(homeX + sign * Math.max(0, 120 - Math.abs(ball.x - goalX)) * 0.06,
    goalX + sign * 6, goalX + sign * 70);

  // GK speed increases slightly when the ball is close/dangerous.
  const danger = 1 - clamp(dist(ball.x, ball.y, goalX, PITCH.midY) / 520, 0, 1);
  const gkSpeed = PLAYER.aiSpeed * (0.85 + danger * 0.55);
  moveToward(gk, targetX, targetY, gkSpeed, dt);
  gk.facing = angleTo(gk.x, gk.y, ball.x, ball.y);

  // Claim loose balls in the box.
  const d = dist(gk.x, gk.y, ball.x, ball.y);
  if (!ball.owner && d < PLAYER.controlRadius + 8 && ball.loft < 22) {
    ball.owner = gk.id;
    ball.lastTouchTeam = gk.team;
    ball.lastTouchPlayer = gk.id;
    attachBallToPlayer(ball, gk);
    gk.kickCooldown = 0.35;
  }

  // If holding ball, distribute quickly.
  if (ball.owner === gk.id) {
    gk.kickCooldown -= dt;
    if (gk.kickCooldown <= 0) {
      const pass = choosePassTarget(state, gk, { minDist: 70, maxDist: 620, forceForward: true, longBias: 1 });
      if (pass) {
        kickBall(ball, pass.angle, pass.power, pass.loft, 0);
        afterKick(state, gk, audio, 0.22, false);
      } else {
        // Safety punt upfield.
        const angle = (goalX < PITCH.midX ? 0 : Math.PI) + (Math.random() - 0.5) * 0.5;
        kickBall(ball, angle, 520, 8, 0);
        afterKick(state, gk, audio, 0.22, false);
      }
    }
  }
}

// ---------------------- Outfield AI ----------------------

function updateOutfieldAI(state, p, dt, audio) {
  const ball = state.ball;
  const team = p.team;
  const opp = opponentOf(team);
  const mateHasBall = ball.owner ? getPlayerById(state, ball.owner)?.team === team : false;
  const oppHasBall = ball.owner ? getPlayerById(state, ball.owner)?.team === opp : false;
  const hasBall = ball.owner === p.id;
  const ballDist = dist(p.x, p.y, ball.x, ball.y);

  p.kickCooldown = Math.max(0, p.kickCooldown - dt);
  p.aiThink = (p.aiThink || 0) - dt;
  p.aiReposition = (p.aiReposition || 0) - dt;

  // Difficulty/tempo: second half plays a touch quicker and presses harder.
  const tempo = 1 + (state.match.half - 1) * 0.07;

  // Stamina management: decide sprint intent before movement.
  const wantSprint = shouldSprint(state, p, hasBall, mateHasBall, oppHasBall, ballDist);
  const sprinting = wantSprint && p.stamina > PLAYER.staminaMinToSprint;
  applyStamina(p, dt, sprinting, hasBall);

  // Base formation anchor shifted by ball position and phase.
  const anchor = formationAnchor(state, p, hasBall, mateHasBall, oppHasBall);
  let targetX = anchor.x;
  let targetY = anchor.y;
  let speed = PLAYER.aiSpeed * tempo;

  if (hasBall) {
    const acted = decideOnBall(state, p, dt, audio, tempo);
    if (acted) return; // pass/shot already moved the ball
    // Dribble toward goal with some evasion.
    const goalX = attackGoalX(state, team);
    const goalY = PITCH.midY + clamp((p.y - PITCH.midY) * 0.35, -60, 60);
    const toGoal = angleTo(p.x, p.y, goalX, goalY);
    const evade = evadeVector(state, p);
    const laneBias = (p.y < PITCH.midY ? -1 : 1) * 0.12; // keep lanes
    const dx = Math.cos(toGoal) * 1.0 + evade.x * 0.9;
    const dy = Math.sin(toGoal) * 1.0 + evade.y * 0.9 + laneBias;
    const n = norm(dx, dy);
    // Probe forward but don't hug touchline; defenders will steer around pressure.
    targetX = p.x + n.x * 78;
    targetY = p.y + n.y * 78;
    speed = PLAYER.aiSpeed * 0.98 * tempo;
  } else if (!ball.owner) {
    const rank = chaseRank(state, p);
    if (rank === 0) {
      // Primary chaser: go straight for the ball, predict slightly.
      targetX = ball.x + ball.vx * 0.08;
      targetY = ball.y + ball.vy * 0.08;
      speed = PLAYER.aiSpeed * 1.08 * tempo;
    } else if (rank === 1 && ballDist < 420) {
      // Support: take a good receiving angle rather than crowding the ball.
      const support = supportSpot(state, p, ball.x, ball.y);
      targetX = support.x;
      targetY = support.y;
      speed = PLAYER.aiSpeed * 0.96 * tempo;
    } else {
      // Hold shape but drift toward likely second ball.
      targetX = anchor.x + clamp(ball.vx * 0.05, -40, 40);
      targetY = anchor.y + clamp(ball.vy * 0.05, -30, 30);
      speed = PLAYER.aiSpeed * 0.88 * tempo;
    }
    // Pick up loose ball.
    if (ballDist < PLAYER.controlRadius && ball.loft < 10) {
      ball.owner = p.id;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      attachBallToPlayer(ball, p);
    }
  } else if (oppHasBall) {
    const rank = pressRank(state, p);
    const carrier = getPlayerById(state, ball.owner);
    if (rank === 0) {
      // Primary presser: close down but contain goal side (don't overrun).
      const press = pressPoint(state, p, carrier || { x: ball.x, y: ball.y });
      targetX = press.x;
      targetY = press.y;
      speed = PLAYER.aiSprintSpeed * 0.96 * tempo;
      // Attempt tackle based on distance + facing + stamina.
      if (carrier) tryTackle(state, p, carrier, dt, audio);
    } else if (rank === 1) {
      // Cover: cut passing lane between carrier and most dangerous receiver.
      const danger = mostDangerousReceiver(state, carrier, team);
      if (carrier && danger) {
        targetX = carrier.x * 0.35 + danger.x * 0.35 + anchor.x * 0.3;
        targetY = carrier.y * 0.35 + danger.y * 0.35 + anchor.y * 0.3;
      } else {
        targetX = anchor.x * 0.6 + ball.x * 0.4;
        targetY = anchor.y * 0.6 + ball.y * 0.4;
      }
      speed = PLAYER.aiSpeed * 0.98 * tempo;
    } else {
      // Mark nearest threat while keeping defensive shape.
      const mark = nearestThreat(state, p, carrier);
      if (mark) {
        const goalX = ownGoalX(state, team);
        const t = 0.45;
        targetX = clamp(mark.x * t + goalX * (1 - t) + (attacksRight(state, team) ? -30 : 30), PITCH.left + 40, PITCH.right - 40);
        targetY = clamp(mark.y * t + PITCH.midY * (1 - t), PITCH.top + 35, PITCH.bottom - 35);
      }
      speed = PLAYER.aiSpeed * 0.84 * tempo;
    }
  } else if (mateHasBall) {
    // Off-ball attack: hold shape, then make a run when there's space.
    const carrier = getPlayerById(state, ball.owner);
    const run = offBallRunTarget(state, p, carrier);
    targetX = run.x;
    targetY = run.y;
    speed = PLAYER.aiSpeed * (run.sprint ? 1.02 : 0.9) * tempo;
    // Avoid bunching around the carrier.
    if (carrier) {
      const d = dist(p.x, p.y, carrier.x, carrier.y);
      if (d < 85) {
        const a = angleTo(carrier.x, carrier.y, p.x, p.y);
        targetX += Math.cos(a) * (85 - d) * 0.9;
        targetY += Math.sin(a) * (85 - d) * 0.9;
      }
    }
  }

  // Apply stamina-aware speed cap.
  const finalSprint = sprinting && p.stamina > 8;
  const maxSpeed = finalSprint ? PLAYER.aiSprintSpeed * tempo : speed;
  moveToward(p,
    clamp(targetX, PITCH.left + p.r, PITCH.right - p.r),
    clamp(targetY, PITCH.top + p.r, PITCH.bottom - p.r),
    maxSpeed, dt);

  // Face the useful direction.
  if (hasBall) p.facing = angleTo(p.x, p.y, attackGoalX(state, team), PITCH.midY);
  else p.facing = angleTo(p.x, p.y, ball.x, ball.y);
}

function decideOnBall(state, p, dt, audio, tempo) {
  const ball = state.ball;
  const team = p.team;
  const goalX = attackGoalX(state, team);
  const goalY = PITCH.midY + clamp((p.y - PITCH.midY) * 0.25, -50, 50);
  const goalDist = dist(p.x, p.y, goalX, goalY);
  const pressure = nearestOpponentDist(state, p);
  const laneToGoal = shootingLaneClear(state, p, goalX, goalY);

  // SHOOT: close range or a clear lane from mid range.
  if (p.kickCooldown <= 0) {
    const close = goalDist < 175;
    const mid = goalDist < 290 && laneToGoal > 0.55 && pressure > 55;
    const desperate = goalDist < 130 && pressure < 30; // forced shot
    if ((close && Math.random() < 0.045 * tempo) || (mid && Math.random() < 0.012 * tempo) || desperate) {
      const charge = clamp(0.42 + (1 - goalDist / 420) * 0.35 + Math.random() * 0.12, 0.25, 0.86);
      return takeShot(state, p, goalX, goalY + (Math.random() - 0.5) * 40, charge, audio);
    }
  }

  // PASS: under pressure, or when a clearly better option appears.
  if (p.kickCooldown <= 0) {
    const pass = choosePassTarget(state, p, { minDist: 50, maxDist: 460, forceForward: false, longBias: 0 });
    if (pass) {
      const mustPass = pressure < 70;
      const goodPass = pressure < 115 && pass.score > 45;
      const patientPass = p.aiThink <= 0 && pass.score > 85 && goalDist > 210;
      if (mustPass || goodPass || patientPass) {
        if (p.aiThink <= 0) p.aiThink = 0.18 + Math.random() * 0.25;
        return doPass(state, p, pass, audio);
      }
    }
    if (p.aiThink <= 0) p.aiThink = 0.25 + Math.random() * 0.35;
  }

  // If totally boxed in and no pass, clear toward a flank.
  if (p.kickCooldown <= 0 && pressure < 34) {
    const clearY = p.y < PITCH.midY ? PITCH.top + 90 : PITCH.bottom - 90;
    const clearX = clamp(p.x + (attacksRight(state, team) ? 140 : -140), PITCH.left + 70, PITCH.right - 70);
    const pass = { angle: angleTo(p.x, p.y, clearX, clearY), power: 420, loft: 4, target: null, score: 1 };
    return doPass(state, p, pass, audio);
  }

  return false;
}

function takeShot(state, p, tx, ty, charge, audio) {
  const ball = state.ball;
  if (ball.owner !== p.id) return false;
  // Fatigue hurts accuracy.
  const fatigue = 1 - p.stamina / PLAYER.staminaMax;
  const err = (Math.random() - 0.5) * (0.05 + fatigue * 0.12 + charge * 0.04);
  const angle = angleTo(p.x, p.y, tx, ty) + err;
  const speed = BALL.shotSpeedMin + (BALL.shotSpeedMax - BALL.shotSpeedMin) * Math.pow(charge, 1.35);
  const loft = 2 + charge * 14;
  // Add a bit of swerve for flavor.
  const curve = (Math.random() - 0.5) * (120 + charge * 260);
  kickBall(ball, angle, speed, loft, curve);
  afterKick(state, p, audio, 0.45 + charge * 0.45, true);
  state.stats.shots[p.team] += 1;
  state.lastShooter = p.team;
  state.shotFlash = 0.2;
  return true;
}

function doPass(state, p, pass, audio) {
  const ball = state.ball;
  if (ball.owner !== p.id) return false;
  kickBall(ball, pass.angle, pass.power, pass.loft || 0, pass.curve || 0);
  afterKick(state, p, audio, 0.32, false);
  // Stats: count completed pass attempt by the team (credit on release).
  if (state.match?.stats?.passes?.[p.team] !== undefined) {
    state.match.stats.passes[p.team] += 1;
  }
  // Commentary is triggered by game layer for human passes; AI gets a ticker nudge.
  if (state.match) {
    pushTickerDirect(state, 'pass');
  }
  return true;
}

function afterKick(state, p, audio, volume, isShot) {
  state.ball.lastTouchTeam = p.team;
  state.ball.lastTouchPlayer = p.id;
  p.kickCooldown = isShot ? 0.3 : 0.22;
  if (audio) audio.kick(volume);
}

function pushTickerDirect(state, kind) {
  // lightweight local import avoidance; game/match owns richer API, but AI can nudge.
  // We keep it simple: set tickerCurrent occasionally via match structure.
  const m = state.match;
  if (!m || !m.ticker) return;
  // Don't spam.
  if (m.tickerTimer > 1.2) return;
  const lines = {
    pass: ['Umpan rapi mengalir!', 'Bola diputar, cari celah!', 'Sentuhan satu-dua yang manis!'],
    tackle: ['Sapuan bersih! Bola direbut.', 'Duel keras, bola pindah kaki!'],
  }[kind];
  if (!lines) return;
  m.ticker.push(lines[Math.floor(Math.random() * lines.length)]);
  if (m.ticker.length > 4) m.ticker.shift();
}

// ---------------------- Decision helpers ----------------------

function choosePassTarget(state, p, opts) {
  const mates = playersOf(state, p.team).filter(m => m.id !== p.id);
  const forwardDir = attacksRight(state, p.team) ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;

  for (const m of mates) {
    const d = dist(p.x, p.y, m.x, m.y);
    if (d < opts.minDist || d > opts.maxDist) continue;
    const forward = (m.x - p.x) * forwardDir;
    const forwardScore = forward * (opts.forceForward ? 1.2 : 0.9);
    const progress = (m.x - (attacksRight(state, p.team) ? PITCH.left : PITCH.right)) * forwardDir;
    const lane = passingLaneClear(state, p, m);
    const open = teammateOpenness(state, m);
    const receive = receiveQuality(state, p, m);
    const gkPenalty = m.isGK ? -120 : 0;
    const longBonus = opts.longBias ? (d * 0.08 * opts.longBias) : 0;
    const score = forwardScore + progress * 0.08 + lane * 110 + open * 90 + receive * 35 - d * 0.12 + longBonus + gkPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = { mate: m, score, d, lane, open };
    }
  }

  if (!best) return null;
  // Lead the pass.
  const passSpeed = clamp(best.d * 1.9, 260, 520);
  let tx = best.mate.x;
  let ty = best.mate.y;
  for (let i = 0; i < 2; i++) {
    const d = dist(p.x, p.y, tx, ty);
    const tLead = clamp(d / Math.max(240, passSpeed), 0.03, 0.55);
    tx = best.mate.x + best.mate.vx * tLead * 0.85;
    ty = best.mate.y + best.mate.vy * tLead * 0.85;
  }
  tx = clamp(tx, PITCH.left + 16, PITCH.right - 16);
  ty = clamp(ty, PITCH.top + 16, PITCH.bottom - 16);
  return {
    target: best.mate,
    angle: angleTo(p.x, p.y, tx, ty),
    power: passSpeed,
    loft: best.d > 320 ? 3.5 : 0,
    score: bestScore,
  };
}

function formationAnchor(state, p, hasBall, mateHasBall, oppHasBall) {
  const ball = state.ball;
  const team = p.team;
  const attRight = attacksRight(state, team);
  const dir = attRight ? 1 : -1;
  const ballShiftX = (ball.x - PITCH.midX) * 0.28;
  const ballShiftY = (ball.y - PITCH.midY) * 0.20;

  // Role-based base offsets.
  const rolePush = {
    GK: 0,
    LB: mateHasBall ? 18 : -8,
    RB: mateHasBall ? 18 : -8,
    CM: mateHasBall ? 28 : -4,
    ST: mateHasBall ? 55 : 10,
  }[p.role] || 0;

  let x = p.homeX + ballShiftX + rolePush * dir;
  let y = p.homeY + ballShiftY;

  // When defending, drop and compact.
  if (oppHasBall) {
    x = p.homeX + ballShiftX * 0.45 - 22 * dir;
    y = p.homeY + (ball.y - PITCH.midY) * 0.28;
    // Fullbacks tuck in.
    if (p.role === 'LB' || p.role === 'RB') {
      x -= 10 * dir;
      y += (PITCH.midY - y) * 0.08;
    }
  }

  // When attacking, widen and step up.
  if (mateHasBall) {
    if (p.role === 'ST') x += 30 * dir;
    if (p.role === 'CM') x += 14 * dir;
  }

  // Keep within pitch with a margin.
  x = clamp(x, PITCH.left + 40, PITCH.right - 40);
  y = clamp(y, PITCH.top + 30, PITCH.bottom - 30);
  return { x, y };
}

function offBallRunTarget(state, p, carrier) {
  const team = p.team;
  const attRight = attacksRight(state, team);
  const dir = attRight ? 1 : -1;
  const ball = state.ball;
  const base = formationAnchor(state, p, false, true, false);
  let x = base.x;
  let y = base.y;
  let sprint = false;

  // Only make a real run if the team is in a decent attacking phase.
  const inAttackingPhase = attRight ? ball.x > PITCH.midX - 120 : ball.x < PITCH.midX + 120;

  if (p.role === 'ST' && inAttackingPhase) {
    // Striker runs into channel / behind line when lane is open.
    const goalX = attackGoalX(state, team);
    const channelY = p.baseHomeY < PITCH.midY ? PITCH.midY - 95 : PITCH.midY + 95;
    const runX = clamp(ball.x + dir * 150, PITCH.left + 120, PITCH.right - 120);
    const runY = clamp(channelY + (ball.y - PITCH.midY) * 0.2, PITCH.top + 70, PITCH.bottom - 70);
    const lane = carrier ? passingLaneClear(state, carrier, { x: runX, y: runY }) : 0.5;
    const space = spaceAround(state, runX, runY, team);
    if (lane > 0.35 && space > 0.35 && p.stamina > 25) {
      x = runX;
      y = runY;
      sprint = true;
    } else {
      x = clamp(base.x + 40 * dir, PITCH.left + 80, PITCH.right - 80);
    }
  } else if (p.role === 'CM' && inAttackingPhase) {
    // CM supports: offer an angle, not straight ahead.
    const side = p.y < PITCH.midY ? -1 : 1;
    x = clamp(ball.x + dir * 70, PITCH.left + 80, PITCH.right - 80);
    y = clamp(ball.y + side * 90, PITCH.top + 70, PITCH.bottom - 70);
    sprint = dist(p.x, p.y, x, y) > 140 && p.stamina > 35;
  } else if ((p.role === 'LB' || p.role === 'RB') && inAttackingPhase) {
    // Wide support run, but don't overcommit.
    x = clamp(base.x + 28 * dir, PITCH.left + 70, PITCH.right - 70);
    y = base.y;
    sprint = false;
  }

  return { x, y, sprint };
}

function supportSpot(state, p, bx, by) {
  // Take a lateral supporting angle so the chaser has an outlet.
  const team = p.team;
  const dir = attacksRight(state, team) ? 1 : -1;
  const side = p.baseHomeY < PITCH.midY ? -1 : 1;
  return {
    x: clamp(bx + dir * 55 + (p.homeX - PITCH.midX) * 0.15, PITCH.left + 60, PITCH.right - 60),
    y: clamp(by + side * 85, PITCH.top + 60, PITCH.bottom - 60),
  };
}

function pressPoint(state, presser, carrier) {
  const team = presser.team;
  const goalX = ownGoalX(state, team);
  const d = dist(presser.x, presser.y, carrier.x, carrier.y);
  // Close range: commit to the tackle. Mid range: contain goal-side.
  // Far: approach the carrier's lane.
  if (d < 46) {
    return { x: carrier.x, y: carrier.y };
  }
  const contain = clamp((d - 40) / 140, 0.20, 0.62);
  // Bias toward goal side of carrier to cut off the direct route to goal.
  const goalSideX = carrier.x + (goalX - carrier.x) * 0.16;
  const goalSideY = carrier.y + (PITCH.midY - carrier.y) * 0.10;
  return {
    x: goalSideX * (1 - contain) + carrier.x * contain,
    y: goalSideY * (1 - contain) + carrier.y * contain,
  };
}

function tryTackle(state, presser, carrier, dt, audio) {
  const ball = state.ball;
  if (ball.owner !== carrier.id) return false;
  const d = dist(presser.x, presser.y, carrier.x, carrier.y);
  if (d > PLAYER.controlRadius + 8) return false;
  if (presser.kickCooldown > 0) return false;

  // Tackle chance tuned by distance, facing, stamina, and whether presser is goal-side.
  const distFactor = clamp(1 - d / (PLAYER.controlRadius + 8), 0, 1);
  const faceDot = facingDot(presser, carrier.x, carrier.y);
  const staminaFactor = clamp(presser.stamina / PLAYER.staminaMax, 0.2, 1);
  const tiredPenalty = carrier.stamina < 20 ? 1.15 : 1.0;
  // Lower base chance so steals feel earned, not random.
  const chance = (0.012 + distFactor * 0.055 + faceDot * 0.02) * staminaFactor * tiredPenalty;
  if (Math.random() < chance) {
    ball.owner = presser.id;
    ball.lastTouchTeam = presser.team;
    ball.lastTouchPlayer = presser.id;
    attachBallToPlayer(ball, presser);
    presser.kickCooldown = 0.28;
    carrier.kickCooldown = 0.35;
    // Nudge stamina: tackles cost effort.
    presser.stamina = Math.max(0, presser.stamina - 6);
    pushTickerDirect(state, 'tackle');
    if (audio) audio.kick(0.18);
    return true;
  }
  // Missed tackle: small cooldown so presser can't spam.
  if (Math.random() < 0.03) presser.kickCooldown = 0.12;
  return false;
}

function facingDot(p, tx, ty) {
  const a = angleTo(p.x, p.y, tx, ty);
  const da = Math.atan2(Math.sin(a - p.facing), Math.cos(a - p.facing));
  return clamp(1 - Math.abs(da) / Math.PI, 0, 1);
}

function nearestOpponentDist(state, p) {
  let best = Infinity;
  for (const o of playersOf(state, opponentOf(p.team))) {
    if (o.isGK) continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < best) best = d;
  }
  return best;
}

function nearestThreat(state, p, carrier) {
  // Mark closest opponent who isn't the carrier and is reasonably advanced.
  let best = null;
  let bestD = Infinity;
  for (const o of playersOf(state, opponentOf(p.team))) {
    if (o.isGK) continue;
    if (carrier && o.id === carrier.id) continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

function mostDangerousReceiver(state, carrier, defendingTeam) {
  if (!carrier) return null;
  const opp = defendingTeam; // team defending
  const att = opponentOf(defendingTeam);
  let best = null;
  let bestScore = -Infinity;
  for (const m of playersOf(state, att)) {
    if (m.id === carrier.id || m.isGK) continue;
    const d = dist(carrier.x, carrier.y, m.x, m.y);
    if (d > 420) continue;
    const lane = passingLaneClear(state, carrier, m);
    const forward = attacksRight(state, att) ? (m.x - carrier.x) : (carrier.x - m.x);
    const score = lane * 70 + forward * 0.6 - d * 0.08;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

// Rank among AI outfielders only (human-controlled player excluded from chasing).
function teamRank(state, p) {
  const ball = state.ball;
  const mates = playersOf(state, p.team).filter(m => !m.isGK && m.id !== state.controlledId);
  if (mates.length === 0) return 0;
  const sorted = mates.slice().sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  const idx = sorted.findIndex(m => m.id === p.id);
  return idx === -1 ? 999 : idx;
}

function chaseRank(state, p) { return teamRank(state, p); }
function pressRank(state, p) { return teamRank(state, p); }

function evadeVector(state, p) {
  let x = 0, y = 0;
  for (const o of playersOf(state, opponentOf(p.team))) {
    if (o.isGK) continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < 95 && d > 0.001) {
      const w = (95 - d) / 95;
      x += ((p.x - o.x) / d) * w;
      y += ((p.y - o.y) / d) * w;
    }
  }
  // Avoid touchlines.
  if (p.y < PITCH.top + 60) y += 0.8;
  if (p.y > PITCH.bottom - 60) y -= 0.8;
  // Nudge toward goal lane if central congestion.
  const goalX = attackGoalX(state, p.team);
  x += (goalX - p.x) * 0.0008;
  return { x, y };
}

function teammateOpenness(state, player) {
  let pressure = 0;
  for (const o of playersOf(state, opponentOf(player.team))) {
    if (o.isGK) continue;
    const d = dist(player.x, player.y, o.x, o.y);
    if (d < 150) pressure += (150 - d) / 150;
  }
  return 1 - clamp(pressure / 2.2, 0, 1);
}

function spaceAround(state, x, y, team) {
  let pressure = 0;
  for (const o of playersOf(state, opponentOf(team))) {
    if (o.isGK) continue;
    const d = dist(x, y, o.x, o.y);
    if (d < 140) pressure += (140 - d) / 140;
  }
  return 1 - clamp(pressure / 2.0, 0, 1);
}

function receiveQuality(state, passer, mate) {
  // Prefer mates facing roughly toward passer/ball and not too crowded.
  const face = facingDot(mate, passer.x, passer.y);
  const open = teammateOpenness(state, mate);
  return open * 0.7 + face * 0.3;
}

function passingLaneClear(state, passer, mate) {
  const opps = playersOf(state, opponentOf(passer.team));
  const dx = mate.x - passer.x;
  const dy = mate.y - passer.y;
  const d = Math.hypot(dx, dy) || 1;
  let block = 0;
  for (const o of opps) {
    const t = clamp(((o.x - passer.x) * dx + (o.y - passer.y) * dy) / (d * d), 0, 1);
    if (t <= 0.05 || t >= 0.95) continue;
    const px = passer.x + dx * t;
    const py = passer.y + dy * t;
    const pd = dist(o.x, o.y, px, py);
    if (pd < 30) block += (30 - pd) / 30;
  }
  return 1 - clamp(block, 0, 1);
}

function shootingLaneClear(state, shooter, tx, ty) {
  const opps = playersOf(state, opponentOf(shooter.team));
  const dx = tx - shooter.x;
  const dy = ty - shooter.y;
  const d = Math.hypot(dx, dy) || 1;
  let block = 0;
  for (const o of opps) {
    if (o.isGK) continue;
    const t = clamp(((o.x - shooter.x) * dx + (o.y - shooter.y) * dy) / (d * d), 0, 1);
    if (t <= 0.05 || t >= 0.9) continue;
    const px = shooter.x + dx * t;
    const py = shooter.y + dy * t;
    const pd = dist(o.x, o.y, px, py);
    if (pd < 26) block += (26 - pd) / 26;
  }
  return 1 - clamp(block, 0, 1);
}

function shouldSprint(state, p, hasBall, mateHasBall, oppHasBall, ballDist) {
  const staminaRatio = p.stamina / PLAYER.staminaMax;
  // Conserve when tired.
  if (staminaRatio < 0.18) return false;
  if (hasBall) {
    // Sprint when breaking away or under moderate pressure, but not always.
    return nearestOpponentDist(state, p) < 110 || (staminaRatio > 0.45 && Math.random() < 0.02);
  }
  if (!state.ball.owner) {
    // Closest chasers sprint.
    const rank = chaseRank(state, p);
    return rank === 0 ? ballDist > 120 : (rank === 1 && ballDist < 220 && staminaRatio > 0.4);
  }
  if (oppHasBall) {
    const rank = pressRank(state, p);
    if (rank === 0) return ballDist < 340 && staminaRatio > 0.2;
    if (rank === 1) return ballDist < 260 && staminaRatio > 0.45;
    return false;
  }
  // Supporting runs: only when making a real run and have stamina.
  if (mateHasBall) {
    return staminaRatio > 0.55 && dist(p.x, p.y, state.ball.x, state.ball.y) > 140 && Math.random() < 0.01;
  }
  return false;
}

function applyStamina(p, dt, sprinting, hasBall) {
  if (sprinting) {
    const drain = PLAYER.staminaDrain * (hasBall ? 0.85 : 0.7);
    p.stamina = Math.max(0, p.stamina - drain * dt);
  } else {
    const regen = PLAYER.staminaRegen * (hasBall ? 0.65 : 0.85);
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + regen * dt);
  }
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    p.vx *= 0.5;
    p.vy *= 0.5;
    return;
  }
  const step = Math.min(d, speed * dt);
  p.vx = (dx / d) * speed;
  p.vy = (dy / d) * speed;
  p.x += (dx / d) * step;
  p.y += (dy / d) * step;
}
