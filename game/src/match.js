// Match state machine: kickoff, play, goal celebration, halftime, full-time, and stats.

import { MATCH, PITCH, TEAM_HOME, TEAM_AWAY } from './config.js';
import { resetPositions, playersOf, getPlayerById } from './entities.js';
import { attachBallToPlayer } from './ball.js';
import { triggerGoalFx } from './particles.js';
import { createRandom, pick } from './random.js';
import { attacksRight, attackGoalX, setSides, flipSides } from './sides.js';

const COMMENTARY = {
  kickoff: [
    'Wasit meniup peluit! Pertandingan dimulai!',
    'Sepak mula! RW 04 vs RT 07, liga kampung paling panas!',
    'Kickoff! Siapa yang akan jadi pahlawan hari ini?',
  ],
  pass: [
    'Umpan rapi mengalir!',
    'Sentuhan satu-dua yang manis!',
    'Bola diputar, cari celah!',
  ],
  shot: [
    'Tendangan keras ke gawang!',
    'Dilepas! Penonton menahan napas!',
    'Shooting! Kiper siap-siap!',
  ],
  goalHome: [
    'GOOOL! RW 04 Merah merobek jala!',
    'GOL! Kampung merah bergemuruh!',
    'RW 04 cetak gol! Warung Sari Rasa traktir sorakan!',
  ],
  goalAway: [
    'GOOOL! RT 07 Biru membalas!',
    'GOL! Biru bikin stadion mini meledak!',
    'RT 07 mencetak gol! Kopi Kampung tumpah saking heboh!',
  ],
  save: [
    'Kiper sigap! Diselamatkan!',
  ],
  halftime: [
    'Babak pertama usai. Saatnya minum es teh!',
    'Turun minum! Pelatih kampung kasih instruksi.',
  ],
  secondHalf: [
    'Babak kedua dimulai! Semangat baru!',
    'Kickoff babak kedua! Masih terbuka lebar!',
  ],
  fulltime: [
    'Peluit panjang! Pertandingan selesai!',
    'Laga sengit berakhir! Terima kasih sudah main!',
  ],
  tackle: [
    'Sapuan bersih! Bola direbut.',
    'Duel keras, bola pindah kaki!',
  ],
};

export function createMatchState() {
  return {
    phase: 'title', // title | kickoff | playing | goal | halftime | fulltime | paused
    prevPhase: 'playing',
    half: 1,
    clock: 0,            // seconds elapsed in current half
    timeScale: 1,
    message: 'SEPAK TANGKIS LEAGUE',
    messageTimer: 0,
    ticker: [],
    tickerTimer: 0,
    tickerCurrent: 'Selamat datang di Sepak Tangkis League! RW 04 Merah vs RT 07 Biru.',
    goalScorer: null,
    goalTeam: null,
    pauseReason: null,
    stats: {
      scoreHome: 0,
      scoreAway: 0,
      shots: { home: 0, away: 0 },
      possession: { home: 0, away: 0 }, // frames/ticks accumulated
      goals: [], // {half, minute, team}
    },
    rng: createRandom(20261207),
  };
}

export function matchMinute(state) {
  const m = state.half !== undefined ? state : state.match;
  const base = m.half === 1 ? 0 : 45;
  const mins = (m.clock / MATCH.halfSeconds) * MATCH.minutesPerHalf;
  return Math.min(base + Math.floor(mins), m.half === 1 ? 45 : 90);
}

export function matchClockLabel(state) {
  const mins = matchMinute(state);
  return `${String(mins).padStart(2,'0')}:00`;
}

/** Reset everyone to formation and put the kicking team's CM on the centre spot. */
export function placeKickoff(state, kickTeam) {
  resetPositions(state);
  const cm = playersOf(state, kickTeam).find(p => p.role === 'CM');
  if (!cm) return;
  const dir = attacksRight(state, kickTeam) ? 1 : -1;
  cm.x = PITCH.midX - dir * 26;
  cm.y = PITCH.midY;
  cm.vx = 0;
  cm.vy = 0;
  cm.facing = kickTeam === 'home' ? 0 : Math.PI;
  cm.kickCooldown = 0;
  state.ball.lastTouchTeam = kickTeam;
  state.ball.lastTouchPlayer = cm.id;
  state.ball.owner = cm.id;
  attachBallToPlayer(state.ball, cm);
}

export function resetMatch(state) {
  const m = state.match;
  m.phase = 'kickoff';
  m.half = 1;
  m.clock = 0;
  m.stats.scoreHome = 0;
  m.stats.scoreAway = 0;
  m.stats.shots.home = 0;
  m.stats.shots.away = 0;
  m.stats.possession.home = 0;
  m.stats.possession.away = 0;
  m.stats.goals = [];
  m.ticker.length = 0;
  m.tickerCurrent = pick(m.rng, COMMENTARY.kickoff);
  m.message = 'KICKOFF!';
  m.messageTimer = 1.5;
  m.goalScorer = null;
  m.goalTeam = null;
  setSides(state, false);
  placeKickoff(state, 'home');
  const cm = playersOf(state, 'home').find(p => p.role === 'CM');
  if (cm) state.controlledId = cm.id;
}

export function startSecondHalf(state) {
  const m = state.match;
  m.half = 2;
  m.clock = 0;
  m.phase = 'kickoff';
  m.message = 'BABAK KEDUA!';
  m.messageTimer = 1.5;
  m.tickerCurrent = pick(m.rng, COMMENTARY.secondHalf);
  flipSides(state);
  placeKickoff(state, 'away');
  const homeCm = playersOf(state, 'home').find(p => p.role === 'CM');
  if (homeCm) state.controlledId = homeCm.id;
}

export function scoreGoal(state, scoringTeam, fx, audio) {
  const m = state.match;
  if (m.phase !== 'playing' && m.phase !== 'kickoff') return;
  m.phase = 'goal';
  m.goalTeam = scoringTeam;
  m.message = 'GOOOL!';
  m.messageTimer = MATCH.goalPause;
  if (scoringTeam === 'home') {
    m.stats.scoreHome += 1;
    m.tickerCurrent = pick(m.rng, COMMENTARY.goalHome);
  } else {
    m.stats.scoreAway += 1;
    m.tickerCurrent = pick(m.rng, COMMENTARY.goalAway);
  }
  m.stats.goals.push({ half: m.half, minute: matchMinute(m), team: scoringTeam });
  // fx
  const gx = attackGoalX(state, scoringTeam);
  triggerGoalFx(fx, gx, PITCH.midY);
  if (audio) audio.goal();
}

export function updateMatch(state, dt, fx, audio) {
  const m = state.match;
  // ticker timing
  m.tickerTimer -= dt;
  if (m.tickerTimer <= 0 && m.ticker.length > 0) {
    m.tickerCurrent = m.ticker.shift();
    m.tickerTimer = 3.5;
  }

  if (m.messageTimer > 0) m.messageTimer -= dt;

  switch (m.phase) {
    case 'title':
      return 'title';
    case 'kickoff':
      // short delay then play
      if (m.messageTimer <= 0) {
        m.phase = 'playing';
        m.message = '';
        if (audio) audio.whistle(1);
      }
      return 'playing-setup';
    case 'playing': {
      m.clock += dt;
      // possession tracking
      const owner = state.ball.owner ? getPlayerById(state, state.ball.owner) : null;
      if (owner) {
        m.stats.possession[owner.team] += dt;
      } else {
        // loose ball: credit by territory slightly
        const homeRight = attacksRight(state, 'home');
        const homeSide = homeRight ? state.ball.x > PITCH.midX : state.ball.x < PITCH.midX;
        if (homeSide) m.stats.possession.home += dt * 0.2;
        else m.stats.possession.away += dt * 0.2;
      }

      if (m.clock >= MATCH.halfSeconds) {
        if (m.half === 1) {
          m.phase = 'halftime';
          m.message = 'TURUN MINUM!';
          m.messageTimer = MATCH.halftimePause;
          m.tickerCurrent = pick(m.rng, COMMENTARY.halftime);
          if (audio) audio.whistle(2);
        } else {
          m.phase = 'fulltime';
          m.message = 'FULL TIME!';
          m.messageTimer = 999;
          m.tickerCurrent = pick(m.rng, COMMENTARY.fulltime);
          if (audio) audio.whistle(3);
        }
      }
      return 'playing';
    }
    case 'goal':
      if (m.messageTimer <= 0) {
        // The conceding team restarts the match.
        const conceding = m.goalTeam === 'home' ? 'away' : 'home';
        placeKickoff(state, conceding);
        const homeNearest = playersOf(state, 'home').find(p => p.role === 'CM') || playersOf(state, 'home')[3];
        if (homeNearest) state.controlledId = homeNearest.id;
        m.phase = 'kickoff';
        m.message = 'KICKOFF!';
        m.messageTimer = 0.9;
      }
      return 'goal';
    case 'halftime':
      if (m.messageTimer <= 0) {
        startSecondHalf(state);
      }
      return 'halftime';
    case 'fulltime':
      return 'fulltime';
    case 'paused':
      return 'paused';
    default:
      return m.phase;
  }
}

export function pushTicker(state, kind) {
  const m = state.match ? state.match : state;
  const lines = COMMENTARY[kind];
  if (!lines) return;
  m.ticker.push(pick(m.rng, lines));
  // keep it short
  if (m.ticker.length > 4) m.ticker.shift();
}

export function getCommentary(kind) {
  const lines = COMMENTARY[kind];
  if (!lines) return '';
  return lines[Math.floor(Math.random() * lines.length)];
}
