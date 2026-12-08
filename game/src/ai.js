// AI for Sepak Tangkis League.
// Decides movement, pressing, passing, and shooting for non-human players.

import { PITCH, PLAYER, BALL, SHOT } from './config.js';
import { clamp, dist, len, norm, angleTo, randRange } from './math.js';
import { playersOf, opponentOf, getPlayerById, allPlayers } from './entities.js';
import { attackGoalX, ownGoalX, attacksRight } from './sides.js';
import { attachBallToPlayer, kickBall } from './ball.js';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function updateAI(state, dt, audio) {
  const humanId = state.controlledId;
  const ball = state.ball;

  // Precompute some shared context per team.
  const ctxHome = buildTeamContext(state, 'home');
  const ctxAway = buildTeamContext(state, 'away');
  const contexts = { home: ctxHome, away: ctxAway };

  // Decide chasers for each team (who closes down the ball).
  assignChasers(state, ctxHome, humanId);
  assignChasers(state, ctxAway, humanId);

  // Update all AI-controlled players.
  for (const p of allPlayers(state)) {
    if (p.id === humanId) continue;
    if (p.kickCooldown > 0) p.kickCooldown = Math.max(0, p.kickCooldown - dt);

    const ctx = contexts[p.team];
    if (p.isGK) {
      updateGoalkeeper(state, p, ctx, dt, audio);
    } else {
      updateOutfield(state, p, ctx, dt, audio, humanId);
    }

    // Constrain to pitch.
    p.x = clamp(p.x, PITCH.left + p.r, PITCH.right - p.r);
    p.y = clamp(p.y, PITCH.top + p.r, PITCH.bottom - p.r);
  }
}

// ---------------------------------------------------------------------------
// Context / role assignment
// ---------------------------------------------------------------------------

function buildTeamContext(state, team) {
  const opp = opponentOf(team);
  const players = playersOf(state, team);
  const opponents = playersOf(state, opp);
  const ball = state.ball;
  const weHaveBall = ball.owner ? getPlayerById(state, ball.owner)?.team === team : false;
  const theyHaveBall = ball.owner ? getPlayerById(state, ball.owner)?.team === opp : false;
  const ballCarrier = ball.owner ? getPlayerById(state, ball.owner) : null;
  const goalX = attackGoalX(state, team);
  const defGoalX = ownGoalX(state, team);
  const dir = attacksRight(state, team) ? 1 : -1; // attacking direction
  return {
    team,
    opp,
    players,
    opponents,
    ball,
    weHaveBall,
    theyHaveBall,
    ballCarrier,
    goalX,
    defGoalX,
    dir,
    chaserId: null,
    supportId: null,
  };
}

function assignChasers(state, ctx, humanId) {
  const { team, players, ball } = ctx;
  // GK never chases far out.
  let bestId = null;
  let bestScore = Infinity;
  let secondId = null;
  let secondScore = Infinity;

  for (const p of players) {
    if (p.isGK) continue;
    // Human-controlled player is not an AI chaser candidate.
    if (p.id === humanId) continue;

    const d = dist(p.x, p.y, ball.x, ball.y);
    // Bias slightly toward players already closer to own goal when defending,
    // and toward forward players when ball is ahead.
    const homeDist = dist(p.x, p.y, p.homeX, p.homeY);
    const score = d + homeDist * 0.08;
    if (score < bestScore) {
      secondScore = bestScore;
      secondId = bestId;
      bestScore = score;
      bestId = p.id;
    } else if (score < secondScore) {
      secondScore = score;
      secondId = p.id;
    }
  }

  // If human is on this team and closest, let them be chaser; pick second as presser.
  if (humanId) {
    const human = getPlayerById(state, humanId);
    if (human && human.team === team && !human.isGK) {
      const humanD = dist(human.x, human.y, ball.x, ball.y);
      if (humanD < bestScore + 20) {
        // Human is effectively chaser; AI supports.
        ctx.chaserId = secondId || bestId;
        ctx.supportId = null;
        // But keep bestId as fallback for pressure logic.
        ctx.pressId = ctx.chaserId;
        return;
      }
    }
  }

  ctx.chaserId = bestId;
  ctx.supportId = secondId;

  // When defending, assign a presser (closest to ball carrier or ball).
  if (!ctx.weHaveBall) {
    ctx.pressId = bestId;
  } else {
    ctx.pressId = bestId;
  }
}

// ---------------------------------------------------------------------------
// Movement helpers
// ---------------------------------------------------------------------------

function moveToward(player, tx, ty, dt, speed, arriveDist = 4) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < arriveDist) {
    player.vx *= Math.pow(0.001, dt);
    player.vy *= Math.pow(0.001, dt);
    // gentle settle
    player.x += (tx - player.x) * Math.min(1, dt * 5);
    player.y += (ty - player.y) * Math.min(1, dt * 5);
    return { arrived: true, dist: d };
  }
  const step = Math.min(d, speed * dt);
  const nx = dx / d;
  const ny = dy / d;
  player.x += nx * step;
  player.y += ny * step;
  player.vx = nx * speed;
  player.vy = ny * speed;
  player.facing = Math.atan2(ny, nx);
  return { arrived: false, dist: d };
}

function staminaSprintFactor(player) {
  // lower stamina => less willing/able to sprint
  return clamp(player.stamina / PLAYER.staminaMax, 0, 1);
}

function maybeSprint(player, dt, wantSprint, drainMult = 1) {
  const can = player.stamina > PLAYER.staminaMinToSprint + 4;
  const sprinting = wantSprint && can;
  if (sprinting) {
    player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * drainMult * dt);
  } else {
    // recover faster when nearly still
    const moving = Math.hypot(player.vx, player.vy) > 20;
    const regen = moving ? PLAYER.staminaRegen * 0.6 : PLAYER.staminaRegen * 1.1;
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + regen * dt);
  }
  const f = 0.84 + 0.16 * staminaSprintFactor(player);
  const base = sprinting ? PLAYER.aiSprintSpeed : PLAYER.aiSpeed;
  return base * f;
}

function keepFacingBall(player, ball) {
  if (Math.hypot(ball.x - player.x, ball.y - player.y) > 1) {
    player.facing = angleTo(player.x, player.y, ball.x, ball.y);
  }
}

// ---------------------------------------------------------------------------
// Goalkeeper AI
// ---------------------------------------------------------------------------

function updateGoalkeeper(state, gk, ctx, dt, audio) {
  const { ball } = ctx;
  const defX = ctx.defGoalX;
  const dir = attacksRight(state, gk.team) ? 1 : -1; // direction team attacks
  // GK should stand between ball and center of goal.
  const goalCenterY = PITCH.midY;
  const goalTop = PITCH.goalTop + 18;
  const goalBot = PITCH.goalBottom - 18;

  // Base position: a bit off line, shifting with ball y.
  const boxDepth = PITCH.penaltyBoxW;
  const maxOut = defX + dir * boxDepth * 0.55; // how far GK may come out
  const minOut = defX + dir * 14;
  const ballDistFromGoal = Math.abs(ball.x - defX);
  const urgency = clamp(1 - ballDistFromGoal / 420, 0, 1);

  // Lateral tracking: follow ball y but clamp to goal frame with some margin.
  const trackY = clamp(ball.y, goalTop, goalBot);
  // When ball is close and central, step out a bit to narrow angle.
  let targetX = clamp(defX + dir * (18 + urgency * 70), Math.min(minOut, maxOut), Math.max(minOut, maxOut));
  let targetY = trackY;

  // If ball is loose and very close inside box, go for it.
  const dBall = dist(gk.x, gk.y, ball.x, ball.y);
  const ballInDanger = ballDistFromGoal < 180 && Math.abs(ball.y - PITCH.midY) < 220;
  if (!ball.owner && ballInDanger && dBall < 160) {
    targetX = clamp(ball.x, Math.min(defX, defX + dir * 160), Math.max(defX, defX + dir * 160));
    targetY = clamp(ball.y, PITCH.top + 30, PITCH.bottom - 30);
  } else if (ball.owner && ctx.theyHaveBall && ballInDanger) {
    // Narrow the angle toward the carrier.
    const carrier = ctx.ballCarrier;
    if (carrier) {
      const toward = dir * (20 + urgency * 90);
      targetX = clamp(defX + toward, Math.min(minOut, maxOut), Math.max(minOut, maxOut));
      // Bias slightly toward the ball carrier side.
      targetY = clamp(goalCenterY + (carrier.y - goalCenterY) * (0.45 + urgency * 0.25), goalTop, goalBot);
    }
  }

  // If GK owns the ball, clear it.
  if (ball.owner === gk.id) {
    gkKickClear(state, gk, ctx, audio);
    return;
  }

  // Move GK (never sprints recklessly, but can move briskly when needed).
  const wantSprint = dBall < 120 && !ball.owner && ballInDanger;
  const speed = maybeSprint(gk, dt, wantSprint, 0.8) * 0.82;
  moveToward(gk, targetX, targetY, dt, speed, 3);
  keepFacingBall(gk, ball);

  // GK can grab loose ball.
  if (!ball.owner && ball.loft < 12 && dBall < PLAYER.controlRadius + 2) {
    ball.owner = gk.id;
    ball.lastTouchTeam = gk.team;
    ball.lastTouchPlayer = gk.id;
    attachBallToPlayer(ball, gk);
  }
}

function gkKickClear(state, gk, ctx, audio) {
  const ball = state.ball;
  if (ball.owner !== gk.id) return;
  // Wait a tiny moment so it doesn't look like instant teleport pass.
  gk.aiThink = (gk.aiThink || 0) - 1/60;
  attachBallToPlayer(ball, gk);
  // Pick a safe outlet: furthest teammate ahead/sideways not too close.
  let best = null;
  let bestScore = -Infinity;
  for (const mate of ctx.players) {
    if (mate.id === gk.id) continue;
    const d = dist(gk.x, gk.y, mate.x, mate.y);
    if (d < 120 || d > 700) continue;
    const forward = (mate.x - gk.x) * ctx.dir;
    const openness = teammateOpenness(state, mate, ctx.opp);
    const score = openness * 140 + forward * 0.6 - Math.abs(mate.y - gk.y) * 0.15 - d * 0.05;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  // If pressured or timer elapsed, boot it.
  const pressure = nearestOpponentDistance(state, gk, ctx.opponents);
  const shouldKick = pressure < 60 || (gk.aiThink || 0) <= -0.25 || !best;
  if (!shouldKick) {
    // Drift a bit to buy angle.
    const safeY = gk.y < PITCH.midY ? PITCH.midY + 40 : PITCH.midY - 40;
    const tx = gk.x + ctx.dir * 10;
    moveToward(gk, tx, clamp(safeY, PITCH.goalTop - 10, PITCH.goalBottom + 10), 1/60, 60);
    keepFacingBall(gk, ball);
    return;
  }
  gk.aiThink = 0.2;
  if (!best) {
    // Clear upfield.
    const angle = (ctx.dir > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.8;
    kickBall(ball, angle, 620, 8, 0);
    ball.lastTouchTeam = gk.team;
    ball.lastTouchPlayer = gk.id;
    gk.kickCooldown = 0.4;
    if (audio) audio.kick(0.5);
    return;
  }
  const lead = leadPassPoint(gk, best, 520);
  const angle = angleTo(gk.x, gk.y, lead.x, lead.y);
  const d = dist(gk.x, gk.y, lead.x, lead.y);
  kickBall(ball, angle, clamp(d * 1.7, 360, 620), 4, 0);
  ball.lastTouchTeam = gk.team;
  ball.lastTouchPlayer = gk.id;
  gk.kickCooldown = 0.4;
  if (state.match?.stats?.passes?.[gk.team] !== undefined) state.match.stats.passes[gk.team] += 1;
  if (audio) audio.kick(0.45);
}

// ---------------------------------------------------------------------------
// Outfield AI
// ---------------------------------------------------------------------------

function updateOutfield(state, p, ctx, dt, audio, humanId) {
  const ball = ctx.ball;
  const hasBall = ball.owner === p.id;

  if (hasBall) {
    updateCarrier(state, p, ctx, dt, audio);
    return;
  }

  // Someone else has ball.
  if (ctx.weHaveBall) {
    updateAttackerOffBall(state, p, ctx, dt);
  } else {
    updateDefender(state, p, ctx, dt, audio, humanId);
  }
}

function updateCarrier(state, p, ctx, dt, audio) {
  const ball = state.ball;
  attachBallToPlayer(ball, p);

  const goalX = ctx.goalX;
  const goalY = PITCH.midY;
  const distToGoal = dist(p.x, p.y, goalX, goalY);
  const dir = ctx.dir;

  // Evaluate options periodically (small think timer to avoid jitter).
  p.aiThink = (p.aiThink || 0) - dt;
  const pressure = nearestOpponentDistance(state, p, ctx.opponents);
  const laneToGoalClear = shootingLaneClear(state, p, goalX, goalY, ctx.opponents);

  // --- Shoot decision ---
  const canShoot = distToGoal < 360 && p.kickCooldown <= 0;
  const inGoodZone = distToGoal < 280 && Math.abs(p.y - PITCH.midY) < 210;
  const veryClose = distToGoal < 150;
  // Shoot if: very close, or good zone with decent lane and a bit of patience.
  if (canShoot && (veryClose || (inGoodZone && laneToGoalClear > 0.35 && (pressure > 18 || p.aiThink <= 0)))) {
    // Charge up a bit by delaying; we simulate by shooting with power based on distance.
    if (p.aiShootWindup === undefined) p.aiShootWindup = 0;
    p.aiShootWindup += dt;
    const needed = veryClose ? 0.12 : 0.28 + (1 - laneToGoalClear) * 0.2;
    // Face goal while winding up.
    p.facing = angleTo(p.x, p.y, goalX, goalY + clamp((p.y - PITCH.midY) * 0.2, -35, 35));
    if (p.aiShootWindup >= needed) {
      aiShoot(state, p, ctx, audio);
      p.aiShootWindup = 0;
      p.aiThink = 0.25;
    } else {
      // slow down while winding up
      const tx = p.x + dir * 6;
      moveToward(p, tx, p.y, dt, PLAYER.aiSpeed * 0.35);
      attachBallToPlayer(ball, p);
    }
    return;
  } else {
    p.aiShootWindup = 0;
  }

  // --- Pass decision ---
  const passTarget = choosePassTarget(state, p, ctx);
  if (passTarget && p.kickCooldown <= 0) {
    const passScore = passTarget.score;
    const shouldPass = (pressure < 34 && passScore > 55) ||
                       (pressure < 55 && passScore > 75) ||
                       (passScore > 105) ||
                       (distToGoal > 420 && passScore > 40 && p.aiThink <= 0);
    // Don't over-pass when clean through on goal.
    const cleanRun = distToGoal < 220 && laneToGoalClear > 0.55 && pressure > 28;
    if (shouldPass && !cleanRun) {
      aiPass(state, p, passTarget.player, ctx, audio);
      p.aiThink = randRange(Math.random, 0.15, 0.35);
      return;
    }
  }

  // --- Dribble / carry ---
  // Move toward goal but avoid bunching into opponents.
  const evade = computeEvadeVector(state, p, ctx);
  let tx = p.x + dir * 120;
  let ty = PITCH.midY + (p.homeY - PITCH.midY) * 0.25;
  // Bias toward goal lane.
  const goalLaneY = clamp(p.y + clamp((goalY - p.y) * 0.35, -80, 80), PITCH.top + 50, PITCH.bottom - 50);
  tx = p.x + dir * 90 + evade.x * 70;
  ty = goalLaneY + evade.y * 90;

  // If near edge, cut inside.
  if (p.y < PITCH.top + 90) ty += 60;
  if (p.y > PITCH.bottom - 90) ty -= 60;
  // If very close to goal but angle bad, drift to center.
  if (distToGoal < 180) {
    ty = lerpSimple(ty, goalY, 0.45);
  }

  tx = clamp(tx, PITCH.left + 30, PITCH.right - 30);
  ty = clamp(ty, PITCH.top + 30, PITCH.bottom - 30);

  const wantSprint = (pressure < 60 && distToGoal < 420) || (pressure < 35) || (distToGoal < 180);
  const speed = maybeSprint(p, dt, wantSprint, 1.0) * 0.98;
  moveToward(p, tx, ty, dt, speed, 2);
  p.facing = angleTo(p.x, p.y, goalX, goalY);
  attachBallToPlayer(ball, p);

  // Occasional panic pass if trapped.
  if (pressure < 18 && p.kickCooldown <= 0) {
    const panic = choosePassTarget(state, p, ctx, true);
    if (panic) {
      aiPass(state, p, panic.player, ctx, audio);
    }
  }
}

function updateAttackerOffBall(state, p, ctx, dt) {
  const ball = ctx.ball;
  const carrier = ctx.ballCarrier;
  const dir = ctx.dir;

  // Formation anchor shifts with ball.
  const ballShiftX = (ball.x - PITCH.midX) * 0.35;
  const ballShiftY = (ball.y - PITCH.midY) * 0.25;
  let tx = p.homeX + ballShiftX;
  let ty = p.homeY + ballShiftY;

  // Make a run into space when ahead of ball and in attacking half.
  const forwardOfBall = (p.homeX - ball.x) * dir > -40;
  const inAttack = (ball.x - PITCH.midX) * dir > -80;
  const isSupport = ctx.supportId === p.id;
  const isChaser = ctx.chaserId === p.id;

  if (isChaser) {
    // Support run: get into a passing lane ahead/side of carrier.
    const side = (p.homeY < PITCH.midY ? -1 : 1);
    tx = ball.x + dir * 120;
    ty = clamp(ball.y + side * 110, PITCH.top + 60, PITCH.bottom - 60);
  } else if (forwardOfBall && inAttack) {
    // Forward run into space.
    const space = findSpaceTarget(state, p, ctx);
    tx = lerpSimple(tx, space.x, 0.55);
    ty = lerpSimple(ty, space.y, 0.55);
  } else {
    // Hold shape but stay available.
    tx = lerpSimple(tx, p.homeX + ballShiftX * 0.8, 0.4);
    ty = lerpSimple(ty, p.homeY + ballShiftY * 0.8, 0.4);
  }

  // Stay onside-ish / within pitch.
  tx = clamp(tx, PITCH.left + 50, PITCH.right - 50);
  ty = clamp(ty, PITCH.top + 45, PITCH.bottom - 45);

  // Avoid clumping with carrier.
  if (carrier) {
    const dc = dist(tx, ty, carrier.x, carrier.y);
    if (dc < 70) {
      const away = norm(tx - carrier.x, ty - carrier.y);
      tx += away.x * (70 - dc);
      ty += away.y * (70 - dc);
    }
  }

  const urgency = isChaser ? 0.9 : 0.5;
  const wantSprint = isChaser && dist(p.x, p.y, tx, ty) > 120 && staminaSprintFactor(p) > 0.35;
  const speed = maybeSprint(p, dt, wantSprint, 0.8) * (0.78 + urgency * 0.18);
  moveToward(p, tx, ty, dt, speed, 6);
  if (Math.hypot(ball.x - p.x, ball.y - p.y) > 1) keepFacingBall(p, ball);
}

function updateDefender(state, p, ctx, dt, audio, humanId) {
  const ball = ctx.ball;
  const carrier = ctx.ballCarrier;
  const dir = ctx.dir;
  const isPresser = ctx.pressId === p.id;
  const isSupport = ctx.supportId === p.id && !isPresser;

  if (isPresser) {
    // Press the ball: close down carrier or loose ball.
    let tx = ball.x;
    let ty = ball.y;
    if (carrier) {
      // Contain: aim at a point between ball and our goal, slightly goal-side.
      const defX = ctx.defGoalX;
      const gkY = PITCH.midY;
      const toGoalX = defX - carrier.x;
      const toGoalY = gkY - carrier.y;
      const n = norm(toGoalX, toGoalY);
      // Stand goal-side and close distance.
      const containDist = 26;
      tx = carrier.x + n.x * containDist;
      ty = carrier.y + n.y * containDist;
      // But if very close, go for the ball directly.
      if (dist(p.x, p.y, carrier.x, carrier.y) < 40) {
        tx = carrier.x;
        ty = carrier.y;
      }
    } else {
      // Loose ball: chase it directly.
      tx = ball.x;
      ty = ball.y;
    }

    // Don't abandon shape completely; clamp pursuit range.
    const maxChase = 420;
    const dHome = dist(tx, ty, p.homeX, p.homeY);
    if (dHome > maxChase) {
      const t = maxChase / dHome;
      tx = p.homeX + (tx - p.homeX) * t;
      ty = p.homeY + (ty - p.homeY) * t;
    }

    tx = clamp(tx, PITCH.left + 30, PITCH.right - 30);
    ty = clamp(ty, PITCH.top + 30, PITCH.bottom - 30);

    const dBall = dist(p.x, p.y, ball.x, ball.y);
    const wantSprint = dBall < 260 || (carrier && dist(p.x, p.y, carrier.x, carrier.y) < 220);
    const speed = maybeSprint(p, dt, wantSprint && staminaSprintFactor(p) > 0.2, 1.1);
    moveToward(p, tx, ty, dt, speed, 2);
    keepFacingBall(p, ball);

    // Attempt tackle / pressure: if close to carrier, poke ball loose.
    if (carrier && p.kickCooldown <= 0 && dBall < PLAYER.controlRadius + 6) {
      tryTackle(state, p, carrier, audio);
    }
    // Pick up loose ball.
    if (!ball.owner && ball.loft < 10 && dBall < PLAYER.controlRadius) {
      ball.owner = p.id;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      attachBallToPlayer(ball, p);
    }
    return;
  }

  // Non-presser defenders hold shape but shift toward ball side.
  const ballShiftX = (ball.x - PITCH.midX) * 0.28;
  const ballShiftY = (ball.y - PITCH.midY) * 0.30;
  let tx = p.homeX + ballShiftX;
  let ty = p.homeY + ballShiftY;

  // Tuck in toward center when defending.
  const defX = ctx.defGoalX;
  tx = lerpSimple(tx, defX + (PITCH.midX - defX) * 0.35 + (p.homeX - defX) * 0.25, 0.15);
  ty = lerpSimple(ty, PITCH.midY + (p.homeY - PITCH.midY) * 0.75 + (ball.y - PITCH.midY) * 0.2, 0.2);

  // Mark dangerous opponents (simple: stay goal-side of nearest forward).
  const mark = nearestThreat(state, p, ctx);
  if (mark && isSupport) {
    // Second defender covers passing lane / supports presser.
    const mx = (mark.x + defX) * 0.5;
    const my = (mark.y + PITCH.midY) * 0.5;
    tx = lerpSimple(tx, mx, 0.45);
    ty = lerpSimple(ty, my, 0.45);
  } else if (mark) {
    // Stay goal-side of mark.
    const goalSideX = mark.x + (defX - mark.x) * 0.25;
    const goalSideY = mark.y + (PITCH.midY - mark.y) * 0.2;
    tx = lerpSimple(tx, goalSideX, 0.35);
    ty = lerpSimple(ty, goalSideY, 0.35);
  }

  // If loose ball is nearby, go for it opportunistically.
  const dBall = dist(p.x, p.y, ball.x, ball.y);
  if (!ball.owner && dBall < 140) {
    tx = ball.x;
    ty = ball.y;
  }

  tx = clamp(tx, PITCH.left + 35, PITCH.right - 35);
  ty = clamp(ty, PITCH.top + 35, PITCH.bottom - 35);

  const wantSprint = !ball.owner && dBall < 120;
  const speed = maybeSprint(p, dt, wantSprint, 0.7) * 0.84;
  moveToward(p, tx, ty, dt, speed, 5);
  keepFacingBall(p, ball);

  // Loose ball pickup.
  if (!ball.owner && ball.loft < 10 && dBall < PLAYER.controlRadius) {
    ball.owner = p.id;
    ball.lastTouchTeam = p.team;
    ball.lastTouchPlayer = p.id;
    attachBallToPlayer(ball, p);
  }
}

// ---------------------------------------------------------------------------
// Decisions: pass / shoot / tackle
// ---------------------------------------------------------------------------

function choosePassTarget(state, passer, ctx, desperate = false) {
  const mates = ctx.players.filter(m => m.id !== passer.id);
  let best = null;
  let bestScore = -Infinity;
  const forward = ctx.dir;

  for (const m of mates) {
    const d = dist(passer.x, passer.y, m.x, m.y);
    if (d < 40 || d > (desperate ? 650 : 460)) continue;
    const fwd = (m.x - passer.x) * forward;
    const openness = teammateOpenness(state, m, ctx.opp);
    const lane = passingLaneClear(state, passer, m, ctx.opponents);
    const goalDist = dist(m.x, m.y, ctx.goalX, PITCH.midY);
    const goalBonus = clamp(1 - goalDist / 500, 0, 1) * 50;
    const forwardBonus = fwd * 0.65;
    const distPenalty = d * 0.12;
    const crowdedPenalty = (1 - openness) * 55;

    let score = forwardBonus + openness * 90 + lane * 70 + goalBonus - distPenalty - crowdedPenalty;
    // Prefer passes that are not backwards unless desperate.
    if (fwd < -30 && !desperate) score -= 25;
    // Slight bonus to striker runs.
    if (m.role === 'ST' && fwd > 0) score += 12;
    // Bonus for switching play to open side.
    if (Math.abs(m.y - passer.y) > 120 && lane > 0.7) score += 10;

    if (score > bestScore) {
      bestScore = score;
      best = { player: m, score, lane, openness };
    }
  }
  return best;
}

function aiPass(state, passer, target, ctx, audio) {
  const ball = state.ball;
  if (!target || ball.owner !== passer.id) return false;

  const lead = leadPassPoint(passer, target, 440);
  const d = dist(passer.x, passer.y, lead.x, lead.y);
  const speed = clamp(d * 1.9, 280, BALL.passSpeed + 140);
  const angle = angleTo(passer.x, passer.y, lead.x, lead.y);
  kickBall(ball, angle, speed, 0);
  ball.lastTouchTeam = passer.team;
  ball.lastTouchPlayer = passer.id;
  passer.kickCooldown = 0.25;
  passer.aiShootWindup = 0;
  if (state.match?.stats?.passes?.[passer.team] !== undefined) state.match.stats.passes[passer.team] += 1;
  if (audio) audio.kick(0.32);
  return true;
}

function aiShoot(state, shooter, ctx, audio) {
  const ball = state.ball;
  if (ball.owner !== shooter.id) return false;
  const goalX = ctx.goalX;
  // Aim at corners depending on keeper position and shooter's y.
  const gk = ctx.opponents.find(p => p.isGK);
  let aimY = PITCH.midY;
  if (gk) {
    // Shoot away from GK.
    const offset = gk.y < PITCH.midY ? 48 : -48;
    aimY = clamp(PITCH.midY + offset + (shooter.y - PITCH.midY) * 0.15, PITCH.goalTop + 18, PITCH.goalBottom - 18);
  } else {
    aimY = clamp(PITCH.midY + (Math.random() - 0.5) * 70, PITCH.goalTop + 18, PITCH.goalBottom - 18);
  }
  // Add slight inaccuracy.
  aimY += (Math.random() - 0.5) * 18;

  const d = dist(shooter.x, shooter.y, goalX, aimY);
  const power = clamp(0.45 + (d / 420) * 0.35 + Math.random() * 0.15, 0.45, 0.98);
  const speed = BALL.shotSpeedMin + (BALL.shotSpeedMax - BALL.shotSpeedMin) * Math.pow(power, SHOT.powerCurve);
  const angle = angleTo(shooter.x, shooter.y, goalX, aimY) + (Math.random() - 0.5) * 0.06;
  const loft = SHOT.minLoft + power * (SHOT.maxLoft - SHOT.minLoft) * 0.7;
  const curve = (Math.random() - 0.5) * 120 * (0.5 + power);

  kickBall(ball, angle, speed, loft, curve);
  ball.lastTouchTeam = shooter.team;
  ball.lastTouchPlayer = shooter.id;
  shooter.kickCooldown = 0.35;
  shooter.aiShootWindup = 0;
  if (state.match?.stats?.shots?.[shooter.team] !== undefined) state.match.stats.shots[shooter.team] += 1;
  state.lastShooter = shooter.team;
  state.shotFlash = 0.2;
  if (audio) audio.kick(0.55 + power * 0.4);
  return true;
}

function tryTackle(state, defender, carrier, audio) {
  const ball = state.ball;
  if (ball.owner !== carrier.id) return false;
  // Chance based on proximity and facing.
  const d = dist(defender.x, defender.y, carrier.x, carrier.y);
  if (d > PLAYER.controlRadius + 8) return false;
  const chance = clamp(0.16 + (PLAYER.controlRadius + 8 - d) * 0.03, 0.1, 0.45);
  defender.kickCooldown = 0.35;
  if (Math.random() < chance) {
    // Poke ball loose away from carrier.
    const angle = angleTo(carrier.x, carrier.y, defender.x, defender.y) + Math.PI + (Math.random() - 0.5) * 0.8;
    ball.owner = null;
    ball.vx = Math.cos(angle) * 220;
    ball.vy = Math.sin(angle) * 220;
    ball.loft = 0;
    ball.loftV = 0;
    ball.lastTouchTeam = defender.team;
    ball.lastTouchPlayer = defender.id;
    if (state.match) pushTickerSafe(state, 'tackle');
    if (audio) audio.kick(0.2);
    return true;
  }
  return false;
}

function pushTickerSafe(state, kind) {
  // Avoid hard dependency on match internals; game/match owns ticker usually.
  const m = state.match;
  if (!m) return;
  const lines = {
    tackle: ['Sapu bersih! Bola direbut.', 'Tekelan keras tapi bersih!', 'Bola lepas dari penguasaan!'],
  };
  const pool = lines[kind] || lines.tackle;
  m.tickerCurrent = pool[Math.floor(Math.random() * pool.length)];
  m.tickerTimer = 1.8;
}

// ---------------------------------------------------------------------------
// Spatial evaluation helpers
// ---------------------------------------------------------------------------

function teammateOpenness(state, player, oppTeamName) {
  const opps = playersOf(state, oppTeamName);
  let pressure = 0;
  for (const o of opps) {
    const d = dist(player.x, player.y, o.x, o.y);
    if (d < 150) pressure += (150 - d) / 150;
  }
  return 1 - clamp(pressure / 2.2, 0, 1);
}

function passingLaneClear(state, passer, mate, opponents) {
  const dx = mate.x - passer.x;
  const dy = mate.y - passer.y;
  const d = Math.hypot(dx, dy) || 1;
  let block = 0;
  for (const o of opponents) {
    if (o.isGK) continue;
    const t = clamp(((o.x - passer.x) * dx + (o.y - passer.y) * dy) / (d * d), 0.05, 0.95);
    const px = passer.x + dx * t;
    const py = passer.y + dy * t;
    const pd = dist(o.x, o.y, px, py);
    if (pd < 34) block += (34 - pd) / 34;
  }
  return 1 - clamp(block, 0, 1);
}

function shootingLaneClear(state, shooter, goalX, goalY, opponents) {
  const dx = goalX - shooter.x;
  const dy = goalY - shooter.y;
  const d = Math.hypot(dx, dy) || 1;
  let block = 0;
  for (const o of opponents) {
    if (o.id === shooter.id) continue;
    const t = clamp(((o.x - shooter.x) * dx + (o.y - shooter.y) * dy) / (d * d), 0.05, 0.95);
    const px = shooter.x + dx * t;
    const py = shooter.y + dy * t;
    const pd = dist(o.x, o.y, px, py);
    const threshold = o.isGK ? 26 : 24;
    if (pd < threshold) block += (threshold - pd) / threshold;
  }
  return 1 - clamp(block, 0, 1);
}

function nearestOpponentDistance(state, player, opponents) {
  let best = Infinity;
  for (const o of opponents) {
    if (o.isGK) continue;
    const d = dist(player.x, player.y, o.x, o.y);
    if (d < best) best = d;
  }
  return best;
}

function nearestThreat(state, defender, ctx) {
  // Most dangerous opponent: closest to defender's goal side / forward.
  let best = null;
  let bestScore = Infinity;
  for (const o of ctx.opponents) {
    if (o.isGK) continue;
    if (ctx.ballCarrier && o.id === ctx.ballCarrier.id) continue;
    const dGoal = dist(o.x, o.y, ctx.defGoalX, PITCH.midY);
    const dSelf = dist(o.x, o.y, defender.x, defender.y);
    const score = dGoal * 0.7 + dSelf * 0.3;
    if (score < bestScore) { bestScore = score; best = o; }
  }
  return best;
}

function computeEvadeVector(state, p, ctx) {
  // Push away from nearby opponents.
  let x = 0;
  let y = 0;
  for (const o of ctx.opponents) {
    if (o.isGK) continue;
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.001 || d > 90) continue;
    const w = (90 - d) / 90;
    x += (dx / d) * w;
    y += (dy / d) * w;
  }
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  return { x, y };
}

function findSpaceTarget(state, p, ctx) {
  // Sample a few candidate points ahead and pick one with most space.
  const dir = ctx.dir;
  const baseX = clamp(p.x + dir * 140, PITCH.left + 60, PITCH.right - 60);
  const baseY = clamp(p.y, PITCH.top + 60, PITCH.bottom - 60);
  const candidates = [
    { x: baseX, y: baseY },
    { x: baseX, y: clamp(baseY - 120, PITCH.top + 60, PITCH.bottom - 60) },
    { x: baseX, y: clamp(baseY + 120, PITCH.top + 60, PITCH.bottom - 60) },
    { x: clamp(p.x + dir * 220, PITCH.left + 60, PITCH.right - 60), y: clamp(PITCH.midY + (p.homeY - PITCH.midY) * 0.6, PITCH.top + 60, PITCH.bottom - 60) },
  ];

  let best = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    const openness = spaceOpenness(state, c.x, c.y, ctx.opponents);
    const goalDist = dist(c.x, c.y, ctx.goalX, PITCH.midY);
    const score = openness * 120 - goalDist * 0.08 - dist(p.x, p.y, c.x, c.y) * 0.05;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

function spaceOpenness(state, x, y, opponents) {
  let pressure = 0;
  for (const o of opponents) {
    const d = dist(x, y, o.x, o.y);
    if (d < 160) pressure += (160 - d) / 160;
  }
  return 1 - clamp(pressure / 2.5, 0, 1);
}

function leadPassPoint(passer, target, passSpeed) {
  let tx = target.x;
  let ty = target.y;
  for (let i = 0; i < 2; i++) {
    const d = dist(passer.x, passer.y, tx, ty);
    const tLead = clamp(d / Math.max(220, passSpeed), 0.04, 0.6);
    tx = target.x + target.vx * tLead * 0.9;
    ty = target.y + target.vy * tLead * 0.9;
    tx = clamp(tx, PITCH.left + 20, PITCH.right - 20);
    ty = clamp(ty, PITCH.top + 20, PITCH.bottom - 20);
  }
  return { x: tx, y: ty };
}

function lerpSimple(a, b, t) {
  return a + (b - a) * t;
}
