// Deterministic screenshot staging for Sepak Tangkis League.
// Stages: kickoff (title/kickoff scene), play (mid action with HUD), goal (celebration), fulltime (result).

import { startNewMatch, stepGame } from './game.js';
import { PITCH } from './config.js';
import { playersOf } from './entities.js';
import { scoreGoal } from './match.js';
import { attachBallToPlayer } from './ball.js';

function makeFakeInput(targetX = 640, targetY = 360) {
  const keys = new Set();
  return {
    moveAxis() {
      let x = 0, y = 0;
      if (keys.has('ArrowLeft')) x -= 1;
      if (keys.has('ArrowRight')) x += 1;
      if (keys.has('ArrowUp')) y -= 1;
      if (keys.has('ArrowDown')) y += 1;
      if (x && y) { const inv = 1/Math.sqrt(2); x*=inv; y*=inv; }
      return { x, y };
    },
    isSprinting() { return keys.has('ShiftLeft'); },
    isShootHeld() { return keys.has('KeyX'); },
    consumeActions() { return []; },
    pointer: { x: targetX, y: targetY, down: false, clicked: false, clickX: targetX, clickY: targetY },
    keys,
    _keys: keys,
  };
}

function stepN(state, n, dt, input, audio) {
  for (let i = 0; i < n; i++) stepGame(state, dt, input, audio);
}

export function stageShot(state, name, audio) {
  // Reset into a fresh match for deterministic baseline
  // Use state's own structures but reset match
  startNewMatch(state, audio);
  // mute crowd for screenshots
  if (audio && audio.setCrowd) { try { audio.setCrowd(0.0); } catch(e) {} }

  const input = makeFakeInput();
  const dt = 1/60;

  if (name === 'kickoff' || name === 'start') {
    // Show kickoff scene: both teams lined up, ball on the centre spot.
    state.match.phase = 'kickoff';
    state.match.message = 'KICKOFF!';
    state.match.messageTimer = 1.2;
    state.match.tickerCurrent = 'Sepak mula! RW 04 vs RT 07, liga kampung paling panas!';
    const cm = playersOf(state, 'home').find(p => p.role === 'CM');
    if (cm) {
      cm.x = PITCH.midX - 26;
      cm.y = PITCH.midY;
      cm.facing = 0;
      cm.stamina = 100;
      state.ball.x = PITCH.midX;
      state.ball.y = PITCH.midY;
      state.ball.owner = cm.id;
      attachBallToPlayer(state.ball, cm);
      state.controlledId = cm.id;
    }
    // small settle
    stepN(state, 3, dt, input, null);
    return;
  }

  if (name === 'play' || name === 'action') {
    // Simulate into an active play moment with ball moving and HUD visible
    state.match.phase = 'playing';
    state.match.message = '';
    state.match.messageTimer = 0;
    state.match.clock = 41; // mid first half
    state.match.tickerCurrent = 'Umpan rapi mengalir! RW 04 Merah membangun serangan.';
    state.stats.shots.home = 3;
    state.stats.shots.away = 2;
    state.stats.possession.home = 24;
    state.stats.possession.away = 16;

    // Position players for a nice attacking scene
    placePlayScene(state);
    // A few frames of live dribble so the animation reads, then pose the HUD.
    input._keys.add('ArrowRight');
    input._keys.add('ArrowUp');
    stepN(state, 14, dt, input, null);
    input._keys.clear();
    const cmPlay = state.teams.home.find(p=>p.role==='CM');
    if (cmPlay) cmPlay.stamina = 64;
    // show charged shot + pass lane + pass flash together
    state.shotCharge = 0.72;
    state.chargingPlayerId = cmPlay ? cmPlay.id : state.controlledId;
    state.passFlash = 0.8;
    state.match.tickerCurrent = 'Umpan rapi mengalir! RW 04 menekan, tahan X untuk tembak!';
    return;
  }

  if (name === 'goal') {
    // Setup a goal celebration at 2-1 after a home strike.
    state.match.phase = 'playing';
    state.match.clock = 63;
    state.stats.scoreHome = 1;
    state.stats.scoreAway = 1;
    state.stats.shots.home = 6;
    state.stats.shots.away = 4;
    state.stats.possession.home = 36;
    state.stats.possession.away = 24;
    state.match.tickerCurrent = 'Tendangan keras ke gawang!';
    placeGoalScene(state);
    // score the goal for home: the scoreboard ticks to 2-1, the crowd erupts
    scoreGoal(state, 'home', state.fx, null);
    // run a few frames so confetti spreads
    stepN(state, 14, dt, input, null);
    // keep the still crisp: no white flash or shaky crop in the screenshot
    state.fx.flash = 0;
    state.fx.shakeTime = 0;
    state.match.message = 'GOOOL!';
    state.match.messageTimer = 2.0;
    return;
  }

  if (name === 'fulltime' || name === 'end') {
    // Show full time result screen
    state.match.phase = 'fulltime';
    state.match.half = 2;
    state.match.clock = 90;
    state.match.message = 'FULL TIME!';
    state.match.messageTimer = 999;
    state.match.tickerCurrent = 'Peluit panjang! Pertandingan selesai!';
    state.stats.scoreHome = 3;
    state.stats.scoreAway = 2;
    state.stats.shots.home = 9;
    state.stats.shots.away = 7;
    state.stats.possession.home = 52;
    state.stats.possession.away = 38;
    state.stats.goals = [
      { half: 1, minute: 18, team: 'home' },
      { half: 1, minute: 39, team: 'away' },
      { half: 2, minute: 61, team: 'away' },
      { half: 2, minute: 79, team: 'home' },
      { half: 2, minute: 86, team: 'home' },
    ];
    // place players in a neutral end position
    placeEndScene(state);
    stepN(state, 2, dt, input, null);
    return;
  }

  // default: kickoff
  state.match.phase = 'kickoff';
}

function placePlayScene(state) {
  const home = playersOf(state, 'home');
  const away = playersOf(state, 'away');
  // Home attacking right side, mid-attack
  const set = (p, x, y) => { p.x = x; p.y = y; p.vx = 0; p.vy = 0; };

  // Home
  set(home.find(p=>p.role==='GK'), 130, 360);
  set(home.find(p=>p.role==='LB'), 400, 200);
  set(home.find(p=>p.role==='RB'), 430, 520);
  set(home.find(p=>p.role==='CM'), 660, 340); // controlled, has ball
  set(home.find(p=>p.role==='ST'), 920, 300);

  // Away
  set(away.find(p=>p.role==='GK'), 1150, 360);
  set(away.find(p=>p.role==='RB'), 820, 190);
  set(away.find(p=>p.role==='LB'), 840, 520);
  set(away.find(p=>p.role==='CM'), 750, 410);
  set(away.find(p=>p.role==='ST'), 560, 430);

  const cm = home.find(p=>p.role==='CM');
  state.controlledId = cm.id;
  state.ball.owner = cm.id;
  state.ball.lastTouchTeam = 'home';
  state.ball.lastTouchPlayer = cm.id;
  cm.facing = 0.2;
  attachBallToPlayer(state.ball, cm);

  // Make one away player press
  const awayCM = away.find(p=>p.role==='CM');
  awayCM.facing = Math.PI;

  // Give a bit of stamina variation
  cm.stamina = 72;
  home.find(p=>p.role==='ST').stamina = 85;
}

function placeGoalScene(state) {
  const home = playersOf(state, 'home');
  const away = playersOf(state, 'away');
  const set = (p, x, y) => { p.x = x; p.y = y; p.vx = 0; p.vy = 0; };

  set(home.find(p=>p.role==='GK'), 140, 360);
  set(home.find(p=>p.role==='LB'), 520, 200);
  set(home.find(p=>p.role==='RB'), 560, 520);
  set(home.find(p=>p.role==='CM'), 760, 380);
  set(home.find(p=>p.role==='ST'), 980, 340);

  set(away.find(p=>p.role==='GK'), 1145, 375); // beaten
  set(away.find(p=>p.role==='RB'), 860, 260);
  set(away.find(p=>p.role==='LB'), 880, 500);
  set(away.find(p=>p.role==='CM'), 720, 340);
  set(away.find(p=>p.role==='ST'), 520, 420);

  // ball in net
  state.ball.owner = null;
  state.ball.x = PITCH.right + 10;
  state.ball.y = 355;
  state.ball.vx = 40;
  state.ball.vy = -10;
  state.ball.loft = 2;
  state.controlledId = home.find(p=>p.role==='ST').id;
  state.lastShooter = 'home';
}

function placeEndScene(state) {
  const home = playersOf(state, 'home');
  const away = playersOf(state, 'away');
  const set = (p, x, y) => { p.x = x; p.y = y; p.vx = 0; p.vy = 0; };
  // spread out tired players
  set(home.find(p=>p.role==='GK'), 140, 360);
  set(home.find(p=>p.role==='LB'), 400, 240);
  set(home.find(p=>p.role==='RB'), 420, 500);
  set(home.find(p=>p.role==='CM'), 600, 340);
  set(home.find(p=>p.role==='ST'), 760, 300);
  set(away.find(p=>p.role==='GK'), 1140, 360);
  set(away.find(p=>p.role==='RB'), 880, 240);
  set(away.find(p=>p.role==='LB'), 860, 500);
  set(away.find(p=>p.role==='CM'), 680, 400);
  set(away.find(p=>p.role==='ST'), 560, 380);
  state.ball.owner = null;
  state.ball.x = PITCH.midX;
  state.ball.y = PITCH.midY;
  state.ball.vx = 0; state.ball.vy = 0;
  home.forEach(p=>p.stamina = 35 + Math.random()*20);
  away.forEach(p=>p.stamina = 30 + Math.random()*20);
}
