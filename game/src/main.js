// Entry point for Sepak Tangkis League.
// Boots the canvas game, runs the fixed-step loop, and exposes shot mode for screenshots.

import { W, H, PHYSICS } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createGame, stepGame, startNewMatch } from './game.js';
import { drawScene } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Handle high-DPI / fit while keeping internal resolution fixed
function fitCanvas() {
  // Canvas internal size stays 1280x720; CSS handles display scaling.
  canvas.width = W;
  canvas.height = H;
}
fitCanvas();

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const input = createInput(canvas);
const audio = createAudio();
const state = createGame();

// Expose for debugging / screenshot harness
window.__game = state;
window.__gameAudio = audio;
window.__gameInput = input;
window.render_game_to_text = renderGameToText;
window.advanceTime = advanceTime;

let last = 0;
let acc = 0;
let running = true;
let forcedDt = null;

function renderGameToText() {
  const m = state.match;
  const ball = state.ball;
  const controlled = state.teams.home.concat(state.teams.away).find(p => p.id === state.controlledId);
  const payload = {
    coordinateSystem: 'origin top-left, x right, y down, units pixels',
    mode: m.phase,
    half: m.half,
    clock: m.clock,
    score: { home: m.stats.scoreHome, away: m.stats.scoreAway },
    shots: m.stats.shots,
    controlled: controlled ? { id: controlled.id, team: controlled.team, x: controlled.x, y: controlled.y, stamina: controlled.stamina } : null,
    ball: { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy, owner: ball.owner, loft: ball.loft },
    message: m.message,
    ticker: m.tickerCurrent,
  };
  return JSON.stringify(payload);
}

function frame(ts) {
  if (!running) return;
  requestAnimationFrame(frame);
  if (!last) { last = ts; drawScene(ctx, state); return; }
  const delta = Math.min(0.05, (ts - last) / 1000);
  last = ts;
  acc += delta;
  const step = PHYSICS.step;
  while (acc >= step) {
    stepGame(state, step, input, audio);
    acc -= step;
  }
  drawScene(ctx, state);
}

function advanceTime(ms) {
  const step = PHYSICS.step;
  const total = ms / 1000;
  let remaining = total;
  // step in fixed increments
  const steps = Math.max(1, Math.round(total / step));
  for (let i = 0; i < steps; i++) {
    stepGame(state, step, input, audio);
  }
  drawScene(ctx, state);
}

function startInteractive() {
  // Start on title screen; user clicks/presses Enter to begin.
  // But also allow direct start via ?autostart=1 for convenience.
  const auto = params.get('autostart');
  if (auto === '1') {
    startNewMatch(state, audio);
  } else {
    // Keep in title phase but make sure render works
    state.match.phase = 'title';
  }
  requestAnimationFrame(frame);
}

function startShotMode(name) {
  // Stage the world to the requested scene then render once.
  try {
    stageShot(state, name, audio);
  } catch (e) {
    console.error('Shot staging error', e);
  }
  // Draw a couple of frames to settle
  drawScene(ctx, state);
  requestAnimationFrame(() => {
    drawScene(ctx, state);
    window.__shotReady = true;
  });
}

// Unlock audio on first gesture
function unlockAudio() {
  audio.unlock();
  window.removeEventListener('pointerdown', unlockAudio);
  window.removeEventListener('keydown', unlockAudio);
}
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

if (shot) {
  // For shots, auto-start match logic so scene has players in place
  state.match.phase = 'title';
  startShotMode(shot);
} else {
  startInteractive();
}
