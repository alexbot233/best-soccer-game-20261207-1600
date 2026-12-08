// Match state machine for Sepak Tangkis League.
// Handles kickoff/playing/goal/halftime/fulltime flow, clock, and match stats.

import { MATCH, PITCH } from './config.js';
import { resetPositions, playersOf } from './entities.js';
import { setSides } from './sides.js';
import { attachBallToPlayer } from './ball.js';
import { triggerGoalFx } from './particles.js';

const KICKOFF_LINES = [
  'Sepak mula! RW 04 Merah vs RT 07 Biru, liga kampung paling panas!',
  'Wasit meniup peluit, bola menggelinding di lapangan tanah legenda!',
  'Sorak penonton kampung membara! Siapa yang akan jadi pahlawan hari ini?',
];

const GOAL_LINES_HOME = [
  'GOOOL! RW 04 Merah membobol gawang! Kampung bergemuruh!',
  'Gila! Tendangan RW 04 masuk! Penonton melompat dari bangku kayu!',
  'RW 04 Merah mencetak gol! Aduh, kiper RT 07 hanya bisa melongo!',
];

const GOAL_LINES_AWAY = [
  'GOOOL! RT 07 Biru membalas! Suara sorak mengguncang pinggir lapangan!',
  'RT 07 Biru mencetak gol! Tembakan jitu, kiper tak berkutik!',
  'Gol untuk RT 07! Kampung sebelah langsung pesta di tepi sawah!',
];

const HALFTIME_LINES = [
  'Babak pertama usai! Pemain istirahat, penonton cari es teh.',
  'Turun minum! Pelatih kampung sibuk memberi arahan sambil kipas-kipas.',
];

const FULLTIME_LINES = [
  'Peluit panjang! Pertandingan selesai, cerita baru lahir di lapangan kampung.',
  'Laga usai! Pemenang dielu-elukan, yang kalah minta revanche minggu depan.',
];

function pickLine(lines, n) {
  return lines[Math.abs(n) % lines.length];
}

export function createMatchState() {
  return {
    phase: 'title', // title | kickoff | playing | goal | halftime | fulltime | paused
    prevPhase: 'title',
    half: 1,
    clock: 0, // seconds elapsed in current half (0..halfSeconds)
    message: 'SEPAK TANGKIS LEAGUE',
    messageTimer: 999,
    subMessage: '',
    kickoffTeam: 'home',
    lastScorer: null,
    ticker: [],
    tickerCurrent: 'Selamat datang di Sepiak Tangkis! RW 04 Merah vs RT 07 Biru.',
    tickerTimer: 3.5,
    stats: {
      scoreHome: 0,
      scoreAway: 0,
      shots: { home: 0, away: 0 },
      passes: { home: 0, away: 0 },
      possession: { home: 0, away: 0 }, // accumulated seconds (approx)
      goals: [], // { half, minute, team }
    },
  };
}

export function resetMatch(state) {
  const m = state.match || createMatchState();
  m.phase = 'kickoff';
  m.prevPhase = 'kickoff';
  m.half = 1;
  m.clock = 0;
  m.message = 'KICKOFF!';
  m.messageTimer = MATCH.kickoffDelay;
  m.subMessage = 'Babak 1 dimulai';
  m.kickoffTeam = 'home';
  m.lastScorer = null;
  m.ticker = [];
  m.tickerCurrent = pickLine(KICKOFF_LINES, Math.floor(Math.random() * KICKOFF_LINES.length));
  m.tickerTimer = 3.0;
  m.stats = {
    scoreHome: 0,
    scoreAway: 0,
    shots: { home: 0, away: 0 },
    passes: { home: 0, away: 0 },
    possession: { home: 0, away: 0 },
    goals: [],
  };

  state.match = m;
  state.stats = m.stats;
  state.homeAttacksRight = true;
  setSides(state, false);
  resetPositions(state);

  // Give kickoff ball to center mid of kickoff team.
  const kicker = playersOf(state, m.kickoffTeam).find(p => p.role === 'CM') || playersOf(state, m.kickoffTeam)[1];
  if (kicker) {
    kicker.x = PITCH.midX - (m.kickoffTeam === 'home' ? 24 : -24);
    kicker.y = PITCH.midY;
    kicker.facing = m.kickoffTeam === 'home' ? 0 : Math.PI;
    state.ball.owner = kicker.id;
    state.ball.lastTouchTeam = kicker.team;
    state.ball.lastTouchPlayer = kicker.id;
    attachBallToPlayer(state.ball, kicker);
  }
  return m;
}

export function matchMinute(match) {
  // Map elapsed half seconds to 0..45 (or 45..90) match minutes.
  const base = match.half === 1 ? 0 : MATCH.minutesPerHalf;
  const frac = MATCH.halfSeconds > 0 ? (match.clock / MATCH.halfSeconds) : 0;
  const min = base + Math.floor(frac * MATCH.minutesPerHalf);
  return Math.max(0, Math.min(90, min));
}

export function matchClockLabel(match) {
  const min = matchMinute(match);
  const sec = Math.floor((match.clock % (MATCH.halfSeconds / MATCH.minutesPerHalf)) * 60 / (MATCH.halfSeconds / MATCH.minutesPerHalf));
  // Show match minutes as MM:SS style within the compressed half for clarity.
  const totalSec = Math.max(0, Math.floor(match.clock));
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60);
  // Prefer the "match minute" display prominently; keep it simple.
  return `${String(min).padStart(2, '0')}'`;
}

export function matchClockDetail(match) {
  const totalSec = Math.max(0, Math.floor(match.clock));
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function pushTicker(state, kind) {
  const m = state.match;
  if (!m) return;
  const lines = {
    pass: [
      'Umpan rapi mengalir! Permainan cantik dari kampung.',
      'Sentuhan satu-dua, bola bergerak cepat!',
      'Umpan terukur, rekan setim siap menerima.',
    ],
    shot: [
      'Tendangan dilepas! Penonton menahan napas!',
      'Peluang! Bola meluncur ke arah gawang!',
      'Ditembak! Kiper harus sigap sekarang!',
    ],
    save: [
      'Kiper sigap! Tembakan diselamatkan!',
      'Penjaga gawang membaca arah bola dengan baik!',
    ],
    tackle: [
      'Sapu bersih! Bola direbut dengan tegas.',
      'Tekelan tepat waktu, serangan diputus!',
    ],
    roam: [
      'Perebutan bola di tengah lapangan makin panas.',
      'Kedua tim saling tekan, tak ada ruang lega.',
    ],
  };
  const pool = lines[kind] || lines.roam;
  const line = pickLine(pool, (m.stats.scoreHome + m.stats.scoreAway + m.stats.shots.home + m.stats.shots.away + Math.floor(state.time || 0)));
  // Avoid spamming same line too quickly.
  if (m.tickerCurrent === line && m.tickerTimer > 1.0) return;
  m.tickerCurrent = line;
  m.tickerTimer = 2.2;
}

export function scoreGoal(state, team, fx, audio) {
  const m = state.match;
  if (!m || m.phase === 'goal' || m.phase === 'halftime' || m.phase === 'fulltime') return;
  if (team === 'home') m.stats.scoreHome += 1;
  else m.stats.scoreAway += 1;
  m.lastScorer = team;
  m.phase = 'goal';
  m.message = 'GOOOL!';
  m.messageTimer = MATCH.goalPause;
  m.subMessage = team === 'home' ? 'RW 04 Merah mencetak gol!' : 'RT 07 Biru mencetak gol!';
  m.kickoffTeam = team === 'home' ? 'away' : 'home'; // conceding team kicks off
  m.stats.goals.push({ half: m.half, minute: matchMinute(m), team });

  const pool = team === 'home' ? GOAL_LINES_HOME : GOAL_LINES_AWAY;
  m.tickerCurrent = pickLine(pool, m.stats.scoreHome + m.stats.scoreAway);
  m.tickerTimer = 3.2;

  // FX at the goal that was scored into.
  const goalX = team === 'home' ? PITCH.right : PITCH.left;
  if (fx) triggerGoalFx(fx, goalX, PITCH.midY);
  if (audio) {
    try { audio.goal(); } catch (e) { /* ignore */ }
  }
}

function beginKickoff(state, team, msg) {
  const m = state.match;
  resetPositions(state);
  m.phase = 'kickoff';
  m.kickoffTeam = team;
  m.message = 'KICKOFF!';
  m.messageTimer = MATCH.kickoffDelay;
  m.subMessage = msg || (m.half === 1 ? 'Babak 1' : 'Babak 2');
  const kicker = playersOf(state, team).find(p => p.role === 'CM') || playersOf(state, team)[1];
  if (kicker) {
    kicker.x = PITCH.midX - (team === 'home' ? 24 : -24);
    kicker.y = PITCH.midY;
    kicker.facing = team === 'home' ? 0 : Math.PI;
    state.ball.owner = kicker.id;
    state.ball.lastTouchTeam = kicker.team;
    state.ball.lastTouchPlayer = kicker.id;
    attachBallToPlayer(state.ball, kicker);
  }
  // keep controlled player sensible
  const humanCM = playersOf(state, state.humanTeam || 'home').find(p => p.role === 'CM');
  if (humanCM) state.controlledId = humanCM.id;
}

function endToHalftime(state, audio) {
  const m = state.match;
  m.phase = 'halftime';
  m.message = 'HALFTIME';
  m.messageTimer = MATCH.halftimePause;
  m.subMessage = 'Ganti sisi! Istirahat sebentar.';
  m.tickerCurrent = pickLine(HALFTIME_LINES, m.stats.scoreHome + m.stats.scoreAway);
  m.tickerTimer = 3.0;
  if (audio) {
    try { audio.whistle(2); audio.setCrowd(0.12); } catch (e) {}
  }
}

function endToFulltime(state, audio) {
  const m = state.match;
  m.phase = 'fulltime';
  m.message = 'FULL TIME!';
  m.messageTimer = 999;
  const h = m.stats.scoreHome;
  const a = m.stats.scoreAway;
  if (h > a) m.subMessage = 'RW 04 Merah menang!';
  else if (a > h) m.subMessage = 'RT 07 Biru menang!';
  else m.subMessage = 'Seri! Pertandingan sengit.';
  m.tickerCurrent = pickLine(FULLTIME_LINES, h + a);
  m.tickerTimer = 4.0;
  if (audio) {
    try { audio.whistle(3); audio.setCrowd(0.1); } catch (e) {}
  }
}

export function updateMatch(state, dt, fx, audio) {
  const m = state.match;
  if (!m) return 'none';

  // Ticker timer always ticks down (except maybe title pause)
  if (m.tickerTimer > 0) {
    m.tickerTimer -= dt;
    if (m.tickerTimer <= 0) {
      m.tickerTimer = 0;
      // Keep current line as ambient; do not blank.
    }
  }

  // Ambient ticker refresh occasionally during play
  if (m.phase === 'playing' && m.tickerTimer <= 0) {
    const ambient = [
      'Penonton kampung bertepuk sambil menikmati es teh.',
      'Bola berpindah kaki, mencari celah di pertahanan.',
      'Pemain sayap mencoba lari ke ruang kosong!',
      'Lini tengah saling sikut berebut kendali bola.',
      'Supporter RW 04 dan RT 07 saling sahut menyemangati.',
    ];
    m.tickerCurrent = pickLine(ambient, Math.floor((state.time || 0) * 0.7) + m.stats.shots.home + m.stats.shots.away);
    m.tickerTimer = 3.2;
  }

  if (m.phase === 'title' || m.phase === 'paused' || m.phase === 'fulltime') {
    return m.phase;
  }

  if (m.phase === 'kickoff') {
    m.messageTimer -= dt;
    if (m.messageTimer <= 0) {
      m.phase = 'playing';
      m.message = '';
      m.subMessage = '';
      m.messageTimer = 0;
      if (audio) {
        try { audio.whistle(1); audio.setCrowd(0.18); } catch (e) {}
      }
    }
    return m.phase;
  }

  if (m.phase === 'goal') {
    m.messageTimer -= dt;
    // keep ball mostly settled (game.js already dampens)
    if (m.messageTimer <= 0) {
      // After goal: if we were in last moments of 2nd half and time is up, end.
      if (m.half === 2 && m.clock >= MATCH.halfSeconds) {
        endToFulltime(state, audio);
      } else if (m.half === 1 && m.clock >= MATCH.halfSeconds) {
        endToHalftime(state, audio);
      } else {
        beginKickoff(state, m.kickoffTeam, m.half === 1 ? 'Lanjut babak 1' : 'Lanjut babak 2');
        if (audio) { try { audio.setCrowd(0.16); } catch (e) {} }
      }
    }
    return m.phase;
  }

  if (m.phase === 'halftime') {
    m.messageTimer -= dt;
    if (m.messageTimer <= 0) {
      // Switch sides and start second half.
      m.half = 2;
      m.clock = 0;
      setSides(state, true);
      beginKickoff(state, 'away', 'Babak 2 dimulai');
      m.tickerCurrent = 'Babak kedua! RW 04 dan RT 07 bertukar sisi.';
      m.tickerTimer = 3.0;
      if (audio) { try { audio.whistle(1); } catch (e) {} }
    }
    return m.phase;
  }

  if (m.phase === 'playing') {
    m.clock += dt;

    // Possession tracking (rough): credit team owning ball, else nearest team.
    let ownerTeam = null;
    if (state.ball && state.ball.owner) {
      const owner = playersOf(state, 'home').concat(playersOf(state, 'away')).find(p => p.id === state.ball.owner);
      if (owner) ownerTeam = owner.team;
    } else if (state.ball) {
      // nearest player
      let best = null;
      let bestD = Infinity;
      for (const p of playersOf(state, 'home').concat(playersOf(state, 'away'))) {
        const dx = p.x - state.ball.x;
        const dy = p.y - state.ball.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best) ownerTeam = best.team;
    }
    if (ownerTeam === 'home') m.stats.possession.home += dt;
    else if (ownerTeam === 'away') m.stats.possession.away += dt;

    if (m.clock >= MATCH.halfSeconds) {
      m.clock = MATCH.halfSeconds;
      if (m.half === 1) {
        endToHalftime(state, audio);
      } else {
        endToFulltime(state, audio);
      }
    }
    return m.phase;
  }

  return m.phase;
}
