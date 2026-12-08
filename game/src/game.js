// Game state creation and per-frame simulation step for Sepak Tangkis League.

import { PITCH, PLAYER } from './config.js';
import { updateBall, attachBallToPlayer } from './ball.js';
import { createBall } from './entities.js';
import { createTeams, allPlayers, playersOf, getPlayerById } from './entities.js';
import { createMatchState, resetMatch, updateMatch, scoreGoal, pushTicker } from './match.js';
import { updateControlledPlayer, tryPass, switchToNearest, autoSwitchControlled, fireShot, fireShotAt, nearestTeammateToPoint } from './playerControl.js';
import { updateAI } from './ai.js';
import { createParticles, updateParticles } from './particles.js';
import { dist, clamp } from './math.js';

export function createGame() {
  const teams = createTeams();
  const ball = createBall();
  const match = createMatchState();
  const fx = createParticles();

  const state = {
    teams,
    ball,
    match,
    fx,
    humanTeam: 'home',
    controlledId: teams.home[3].id, // CM
    shotCharge: 0,
    chargingPlayerId: null,
    lastShooter: null,
    shotFlash: 0,
    passFlash: 0,
    time: 0,
    // convenience mirrors
    stats: match.stats,
    ticker: match.ticker,
  };

  // make match.stats reference same object (it is)
  state.stats = match.stats;
  return state;
}

export function startNewMatch(state, audio) {
  resetMatch(state);
  // ensure controlled player is home CM
  const cm = playersOf(state, 'home').find(p => p.role === 'CM') || playersOf(state, 'home')[3];
  state.controlledId = cm.id;
  state.shotCharge = 0;
  state.chargingPlayerId = null;
  state.passFlash = 0;
  state.shotFlash = 0;
  state.fx.pieces.length = 0;
  state.fx.shakeTime = 0;
  state.fx.flash = 0;
  if (audio) {
    audio.ensure();
    audio.resume();
    audio.whistle(1);
    audio.setCrowd(0.18);
  }
}

export function stepGame(state, dt, input, audio) {
  state.time += dt;
  if (state.shotFlash > 0) state.shotFlash = Math.max(0, state.shotFlash - dt);
  if (state.passFlash > 0) state.passFlash = Math.max(0, state.passFlash - dt);

  const phase = state.match.phase;

  // Always process input actions so title/pause can respond to Enter/click/esc
  handleActions(state, input, audio);

  if (state.match.phase === 'paused' || state.match.phase === 'title') {
    updateParticles(state.fx, dt);
    return;
  }

  // Update match timer/state machine
  const mode = updateMatch(state, dt, state.fx, audio);

  // Allow some movement during kickoff? keep players mostly still before whistle
  if (state.match.phase === 'kickoff') {
    // gentle idle: keep ball attached
    const owner = state.ball.owner ? getPlayerById(state, state.ball.owner) : null;
    if (owner) attachBallToPlayer(state.ball, owner);
    updateParticles(state.fx, dt);
    // still allow player to orient
    updateControlledPlayer(state, input, dt, audio);
    // but don't let them run away with ball before whistle (clamp to small area)
    clampKickoffPositions(state);
    return;
  }

  if (state.match.phase === 'halftime' || state.match.phase === 'fulltime' || state.match.phase === 'goal') {
    // Ball can still roll a bit during goal celebration for drama, but stop after
    if (state.match.phase === 'goal') {
      updateBall(state.ball, dt * 0.4, audio);
    }
    updateParticles(state.fx, dt);
    return;
  }

  if (state.match.phase !== 'playing') {
    updateParticles(state.fx, dt);
    return;
  }

  // Auto switch controlled player when useful
  autoSwitchControlled(state);

  // Update human-controlled player
  updateControlledPlayer(state, input, dt, audio);

  // Update AI players
  updateAI(state, dt, audio);

  // Resolve player-player overlaps (simple separation)
  resolvePlayerCollisions(state);

  // Ball physics
  const ballEvent = updateBall(state.ball, dt, audio);

  // Bodies in the way: keepers can catch, outfielders deflect. This is what makes
  // a well-placed shot beat the keeper instead of every shot being a goal.
  if (!ballEvent.goal) resolveBallPlayerCollisions(state, audio);

  // Loose ball pickup: if ball is free and near any player, allow pickup
  if (!state.ball.owner && state.ball.loft < 10) {
    tryPickup(state);
  }

  // Goal?
  if (ballEvent.goal) {
    scoreGoal(state, ballEvent.goal, state.fx, audio);
  }

  // Commentary triggers
  if (state.shotFlash > 0.14) {
    pushTicker(state, 'shot');
  }

  updateParticles(state.fx, dt);

  // crowd level based on action
  const ballNearGoal = state.ball.x < PITCH.left + 220 || state.ball.x > PITCH.right - 220;
  const targetCrowd = ballNearGoal ? 0.28 : 0.16;
  if (audio) audio.setCrowd(targetCrowd);
}

function handleActions(state, input, audio) {
  const actions = input.consumeActions();
  const controlled = getPlayerById(state, state.controlledId);
  for (const a of actions) {
    if (a.type === 'pause') {
      togglePause(state, audio);
    } else if (a.type === 'confirm') {
      handleConfirm(state, audio);
    } else if (a.type === 'pass') {
      if (state.match.phase === 'playing' && controlled && state.ball.owner === controlled.id) {
        const ok = tryPass(state, controlled, 0, 0, audio, false);
        if (ok) pushTicker(state, 'pass');
      }
    } else if (a.type === 'click') {
      if (state.match.phase === 'title') {
        startNewMatch(state, audio);
      } else if (state.match.phase === 'fulltime') {
        startNewMatch(state, audio);
      } else if (state.match.phase === 'paused') {
        togglePause(state, audio);
      } else if (state.match.phase === 'playing') {
        if (controlled && state.ball.owner === controlled.id) {
          // Click a teammate to pass to them; click upfield to shoot at that spot.
          const mate = nearestTeammateToPoint(state, controlled, a.x, a.y, 170);
          const forward = controlled.team === 'home' ? a.x > PITCH.midX : a.x < PITCH.midX;
          if (mate) {
            const ok = tryPass(state, controlled, mate.x, mate.y, audio, true);
            if (ok) pushTicker(state, 'pass');
          } else if (forward) {
            const d = dist(controlled.x, controlled.y, a.x, a.y);
            fireShotAt(state, controlled, a.x, a.y, clamp(d / 620, 0.35, 0.92), audio);
            pushTicker(state, 'shot');
          } else {
            const ok = tryPass(state, controlled, a.x, a.y, audio, true);
            if (ok) pushTicker(state, 'pass');
          }
        } else {
          // switch to nearest player to click/ball
          switchToNearest(state, state.humanTeam, a.x, a.y);
        }
      }
    }
  }
}

function handleConfirm(state, audio) {
  if (state.match.phase === 'title') {
    startNewMatch(state, audio);
  } else if (state.match.phase === 'fulltime') {
    startNewMatch(state, audio);
  } else if (state.match.phase === 'paused') {
    togglePause(state, audio);
  }
}

export function togglePause(state, audio) {
  if (state.match.phase === 'playing' || state.match.phase === 'kickoff') {
    state.match.prevPhase = state.match.phase;
    state.match.phase = 'paused';
    if (audio) audio.setCrowd(0.05);
  } else if (state.match.phase === 'paused') {
    state.match.phase = state.match.prevPhase || 'playing';
    if (audio) audio.setCrowd(0.16);
  }
}

function resolveBallPlayerCollisions(state, audio) {
  const ball = state.ball;
  if (ball.owner) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 45 || ball.loft > 18) return;
  for (const p of allPlayers(state)) {
    if (p.kickCooldown > 0) continue;
    const dx = ball.x - p.x;
    const dy = ball.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > p.r + ball.r) continue;

    if (p.isGK && speed > 110) {
      // A keeper reads a shot and claims it.
      ball.owner = p.id;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      attachBallToPlayer(ball, p);
      p.kickCooldown = 0.55;
      state.match.tickerCurrent = 'Kiper sigap! Tembakan diselamatkan!';
      state.match.tickerTimer = 2.2;
      if (audio) audio.kick(0.18);
      return;
    }

    // Outfielder blocks/deflects the ball with his body.
    const nx = d > 0.001 ? dx / d : (ball.vx >= 0 ? 1 : -1);
    const ny = d > 0.001 ? dy / d : 0;
    const dot = ball.vx * nx + ball.vy * ny;
    if (dot < 0) {
      ball.vx -= 2 * dot * nx;
      ball.vy -= 2 * dot * ny;
    }
    ball.vx *= 0.5;
    ball.vy *= 0.5;
    ball.x = p.x + nx * (p.r + ball.r + 1);
    ball.y = p.y + ny * (p.r + ball.r + 1);
    ball.lastTouchTeam = p.team;
    ball.lastTouchPlayer = p.id;
    p.kickCooldown = 0.18;
    if (audio) audio.bounce();
    return;
  }
}

function tryPickup(state) {
  const ball = state.ball;
  let best = null;
  let bestD = Infinity;
  for (const p of allPlayers(state)) {
    if (p.kickCooldown > 0) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < PLAYER.controlRadius && d < bestD) {
      // goalkeepers can grab in box more reliably (handled in AI) but allow anyway
      bestD = d;
      best = p;
    }
  }
  if (best) {
    ball.owner = best.id;
    ball.lastTouchTeam = best.team;
    ball.lastTouchPlayer = best.id;
    attachBallToPlayer(ball, best);
  }
}

function resolvePlayerCollisions(state) {
  const players = allPlayers(state);
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minD = a.r + b.r - 2;
      if (d > 0.001 && d < minD) {
        const push = (minD - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        // keep in bounds
        a.x = clamp(a.x, PITCH.left + a.r, PITCH.right - a.r);
        a.y = clamp(a.y, PITCH.top + a.r, PITCH.bottom - a.r);
        b.x = clamp(b.x, PITCH.left + b.r, PITCH.right - b.r);
        b.y = clamp(b.y, PITCH.top + b.r, PITCH.bottom - b.r);
      }
    }
  }
}

function clampKickoffPositions(state) {
  // prevent controlled player from dragging ball too far before kickoff whistle
  const owner = getPlayerById(state, state.ball.owner);
  if (!owner) return;
  const cx = PITCH.midX;
  const cy = PITCH.midY;
  const maxD = 90;
  for (const p of allPlayers(state)) {
    const d = dist(p.x, p.y, cx, cy);
    if (d > maxD && p.id !== owner.id) {
      // nudge back toward home
      p.x += (p.homeX - p.x) * 0.05;
      p.y += (p.homeY - p.y) * 0.05;
    }
  }
}
