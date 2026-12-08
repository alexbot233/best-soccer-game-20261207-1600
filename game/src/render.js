// Renders the full game: pitch, players, ball, HUD, overlays, and screens.
// Pure drawing based on game state.

import { W, H, PITCH, COLORS, TEAM_HOME, TEAM_AWAY, MATCH } from './config.js';
import { drawPitch } from './pitch.js';
import { allPlayers, getPlayerById } from './entities.js';
import { matchClockLabel, matchMinute } from './match.js';
import { shakeOffset, drawParticles } from './particles.js';
import { clamp } from './math.js';
import { findBestPassTarget } from './playerControl.js';

export function drawScene(ctx, state) {
  const fx = state.fx;
  const shake = shakeOffset(fx);

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.translate(shake.x, shake.y);

  drawPitch(ctx, state);
  drawPassLane(ctx, state);
  drawBallTrail(ctx, state.ball);
  drawPlayers(ctx, state);
  drawBall(ctx, state.ball);
  drawParticles(ctx, fx);

  ctx.restore();

  // HUD (not shaken)
  drawScoreboard(ctx, state);
  drawTicker(ctx, state);
  drawStaminaBar(ctx, state);
  drawControlsHint(ctx, state);
  drawShotCharge(ctx, state);

  // overlays
  if (state.match.phase === 'title') drawTitleScreen(ctx, state);
  else if (state.match.phase === 'paused') drawPauseScreen(ctx, state);
  else if (state.match.phase === 'halftime') drawHalftimeScreen(ctx, state);
  else if (state.match.phase === 'fulltime') drawFullTimeScreen(ctx, state);
  else if (state.match.phase === 'goal') drawGoalOverlay(ctx, state);
  else if (state.match.phase === 'kickoff') drawKickoffOverlay(ctx, state);
}

// A subtle dashed lane shows who Space/C will pick out, so shaping a pass reads
// before the ball leaves the foot.
function drawPassLane(ctx, state) {
  if (state.match.phase !== 'playing' && state.match.phase !== 'kickoff') return;
  const p = getPlayerById(state, state.controlledId);
  if (!p || state.ball.owner !== p.id) return;
  const target = findBestPassTarget(state, p);
  if (!target) return;
  const tx = target.x + target.vx * 0.18;
  const ty = target.y + target.vy * 0.18;

  ctx.save();
  // lane
  ctx.strokeStyle = 'rgba(255,248,106,0.42)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  // target ring
  ctx.strokeStyle = 'rgba(155,227,155,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(target.x, target.y, target.r + 6, 0, Math.PI * 2);
  ctx.stroke();
  // lead marker
  ctx.fillStyle = 'rgba(255,248,106,0.85)';
  ctx.beginPath();
  ctx.arc(tx, ty, 4, 0, Math.PI * 2);
  ctx.fill();
  // label
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('UMPAN', target.x, target.y - target.r - 8);
  ctx.restore();
}

function drawBallTrail(ctx, ball) {
  const t = ball.trail;
  if (t.length < 2) return;
  for (let i = 0; i < t.length; i++) {
    const p = t[i];
    const a = (i / t.length) * 0.20;
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, ball.r * (0.45 + (i / t.length) * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  // speed streak when moving fast
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 260 && t.length > 3) {
    const last = t[0];
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = ball.r * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(ball.x, ball.y);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBall(ctx, ball) {
  const x = ball.x;
  const y = ball.y;
  const r = ball.r;
  const loft = ball.loft || 0;
  const loftScale = 1 + loft * 0.008;

  // shadow (grows/shrinks with loft)
  const shR = r * (1.0 + loft * 0.012);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(x + 2 + loft * 0.08, y + 3 + loft * 0.28, shR * 1.05, shR * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();

  const by = y - loft * 0.75;
  const br = r * loftScale;

  // ball body
  const grad = ctx.createRadialGradient(x - br * 0.35, by - br * 0.35, br * 0.2, x, by, br);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#d8d8d0');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, by, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4a4a42';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // simple pentagon pattern
  ctx.fillStyle = '#3a3a3a';
  drawPentagon(ctx, x, by, br * 0.45);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * br * 0.72, by + Math.sin(a) * br * 0.72, br * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // seam lines
  ctx.strokeStyle = 'rgba(60,60,60,0.5)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * br * 0.45, by + Math.sin(a) * br * 0.45);
    ctx.lineTo(x + Math.cos(a) * br * 0.92, by + Math.sin(a) * br * 0.92);
    ctx.stroke();
  }

  // highlight
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(x - br * 0.3, by - br * 0.3, br * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function drawPentagon(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawPlayers(ctx, state) {
  // draw in y order for slight depth
  const list = allPlayers(state).slice().sort((a, b) => a.y - b.y);
  for (const p of list) drawPlayer(ctx, state, p);
}

function roleNumber(role, isGK) {
  if (isGK) return '1';
  return ({ LB: '2', RB: '3', CM: '8', ST: '9' }[role] || '7');
}

function drawPlayer(ctx, state, p) {
  const kit = p.team === 'home' ? TEAM_HOME : TEAM_AWAY;
  const isControlled = p.id === state.controlledId;
  const x = p.x;
  const y = p.y;
  const r = p.r;

  // selection ring
  if (isControlled) {
    ctx.save();
    ctx.strokeStyle = '#fff86a';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(x, y, r + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // arrow indicator
    ctx.fillStyle = '#fff86a';
    ctx.beginPath();
    ctx.moveTo(x, y - r - 16);
    ctx.lineTo(x - 5, y - r - 9);
    ctx.lineTo(x + 5, y - r - 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + r * 0.55, r * 0.95, r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // legs
  ctx.strokeStyle = kit.skin;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const run = Math.sin((state.time * 10) + p.id) * (Math.hypot(p.vx, p.vy) > 20 ? 2.5 : 0.5);
  const legSpread = 4;
  ctx.beginPath();
  ctx.moveTo(x - legSpread, y + 2);
  ctx.lineTo(x - legSpread - 2 + run, y + r - 1);
  ctx.moveTo(x + legSpread, y + 2);
  ctx.lineTo(x + legSpread + 2 - run, y + r - 1);
  ctx.stroke();

  // socks/shoes
  ctx.strokeStyle = '#eee';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - legSpread - 1 + run * 0.4, y + r - 5);
  ctx.lineTo(x - legSpread - 2 + run, y + r - 1);
  ctx.moveTo(x + legSpread + 1 - run * 0.4, y + r - 5);
  ctx.lineTo(x + legSpread + 2 - run, y + r - 1);
  ctx.stroke();

  // shorts
  ctx.fillStyle = kit.shorts;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, r * 0.72, r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // shirt body with shading
  const shirt = p.isGK ? kit.keeper : kit.shirt;
  const shirt2 = p.isGK ? kit.keeper2 : kit.shirt2;
  const bodyGrad = ctx.createRadialGradient(x - r * 0.2, y - r * 0.35, r * 0.1, x, y - 2, r * 0.85);
  bodyGrad.addColorStop(0, shirt);
  bodyGrad.addColorStop(1, shirt2);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(x, y - 3, r * 0.78, 0, Math.PI * 2);
  ctx.fill();

  // shirt stripe detail
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y - 3, r * 0.78, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x - r, y - 7, r * 2, 4);
  ctx.fillStyle = shirt2;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(x - r, y + 1, r * 2, 4);
  ctx.globalAlpha = 1;
  ctx.restore();

  // outline
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y - 3, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // number
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roleNumber(p.role, p.isGK), x, y - 2);

  // head
  ctx.fillStyle = kit.skin;
  ctx.beginPath();
  ctx.arc(x, y - r * 0.55, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // hair
  ctx.fillStyle = '#2b1b10';
  ctx.beginPath();
  ctx.arc(x, y - r * 0.62, r * 0.40, Math.PI, Math.PI * 2);
  ctx.fill();

  // face direction dot
  const dx = Math.cos(p.facing) * r * 0.18;
  const dy = Math.sin(p.facing) * r * 0.18;
  ctx.fillStyle = '#2b1b10';
  ctx.beginPath();
  ctx.arc(x + dx, y - r * 0.52 + dy * 0.3, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // controlled / GK label
  if (isControlled || p.isGK) {
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    roundRect(ctx, x - 14, y + r + 11, 28, 12, 4);
    ctx.fill();
    ctx.fillStyle = isControlled ? '#fff86a' : '#ffffff';
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isControlled ? p.role : 'GK', x, y + r + 17);
  }

  // stamina pip for controlled
  if (isControlled) {
    const sw = 30;
    const sh = 4;
    const sx = x - sw / 2;
    const sy = y + r + 6;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(sx, sy, sw, sh);
    const ratio = clamp(p.stamina / 100, 0, 1);
    ctx.fillStyle = ratio > 0.35 ? '#7CFC6A' : (ratio > 0.18 ? '#ffcc55' : '#ff6b6b');
    ctx.fillRect(sx, sy, sw * ratio, sh);
  }
}

function drawScoreboard(ctx, state) {
  const m = state.match;
  const x = W / 2;
  const y = 6;
  const w = 640;
  const h = 68;

  ctx.save();
  // panel
  roundRect(ctx, x - w / 2, y, w, h, 10);
  ctx.fillStyle = 'rgba(10, 24, 12, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const leftX = x - w / 2;
  // home colour block + name
  ctx.fillStyle = TEAM_HOME.shirt;
  roundRect(ctx, leftX + 8, y + 10, 44, h - 20, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(TEAM_HOME.short, leftX + 30, y + h / 2 + 1);

  // away colour block + name
  ctx.fillStyle = TEAM_AWAY.shirt;
  roundRect(ctx, x + w / 2 - 52, y + 10, 44, h - 20, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(TEAM_AWAY.short, x + w / 2 - 30, y + h / 2 + 1);

  // full team names
  ctx.fillStyle = '#f6fbf6';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(TEAM_HOME.name, leftX + 60, y + h / 2 - 6);
  ctx.textAlign = 'right';
  ctx.fillText(TEAM_AWAY.name, x + w / 2 - 60, y + h / 2 - 6);

  // score
  ctx.textAlign = 'center';
  ctx.font = 'bold 32px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${m.stats.scoreHome}  -  ${m.stats.scoreAway}`, x, y + h / 2 - 4);

  // clock, always visible under the score
  const clockLabel = formatMatchClock(state);
  ctx.font = 'bold 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#f4d35e';
  ctx.fillText(clockLabel, x, y + h - 11);

  // half label
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = '#d4e6d4';
  const halfLabel = state.match.half === 1 ? 'BABAK 1' : 'BABAK 2';
  ctx.fillText(halfLabel, x, y + 12);

  // small league tag
  ctx.textAlign = 'left';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(244,211,94,0.85)';
  ctx.fillText('LIGA SEPAK TANGKIS', leftX + 10, y + 12);

  // live mini-stats
  ctx.textAlign = 'right';
  ctx.font = '9px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(220,235,220,0.85)';
  const shots = m.stats.shots || { home: 0, away: 0 };
  const poss = possessionPct(state);
  ctx.fillText(`Tembakan ${shots.home}-${shots.away}  ·  Bola ${poss.home}%-${poss.away}%`, x + w / 2 - 10, y + 12);

  ctx.restore();
}

function possessionPct(state) {
  const p = state.match.stats.possession || { home: 0, away: 0 };
  const total = p.home + p.away;
  if (total < 0.01) return { home: 50, away: 50 };
  const h = Math.round((p.home / total) * 100);
  return { home: h, away: 100 - h };
}

function formatMatchClock(state) {
  const m = state.match;
  const baseMin = m.half === 1 ? 0 : 45;
  const totalSeconds = (m.clock / MATCH.halfSeconds) * (MATCH.minutesPerHalf * 60);
  const mins = baseMin + Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const displayMin = Math.min(mins, m.half === 1 ? 45 : 90);
  return `${String(displayMin).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function drawTicker(ctx, state) {
  const text = state.match.tickerCurrent || '';
  if (!text) return;
  const y = H - 34;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 24, 12, 0.84)';
  ctx.fillRect(0, y, W, 34);
  ctx.fillStyle = '#f4d35e';
  ctx.fillRect(0, y, 6, 34);
  // subtle pulse marker
  ctx.fillStyle = 'rgba(244,211,94,0.18)';
  ctx.fillRect(6, y, 120, 34);
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillStyle = '#f6fbf6';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('KOMENTAR: ' + text, 18, y + 17);
  ctx.restore();
}

function drawStaminaBar(ctx, state) {
  const p = getPlayerById(state, state.controlledId);
  if (!p) return;
  const w = 230;
  const h = 18;
  const x = 24;
  const y = H - 66;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  roundRect(ctx, x, y, w, h, 7);
  ctx.fill();
  const ratio = clamp(p.stamina / 100, 0, 1);
  const color = ratio > 0.4 ? '#63d471' : (ratio > 0.2 ? '#f2c94c' : '#eb5757');
  ctx.fillStyle = color;
  roundRect(ctx, x + 2, y + 2, (w - 4) * ratio, h - 4, 6);
  ctx.fill();
  // notch marks
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const nx = x + (w * i) / 4;
    ctx.beginPath(); ctx.moveTo(nx, y + 2); ctx.lineTo(nx, y + h - 2); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 7);
  ctx.stroke();
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillStyle = '#f6fbf6';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('STAMINA', x + 8, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(p.stamina)}`, x + w - 8, y + h / 2 + 0.5);

  // player name label
  ctx.textAlign = 'left';
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText(`Kamu: ${p.role} ${TEAM_HOME.short}`, x, y - 7);
  ctx.restore();
}

function drawControlsHint(ctx, state) {
  if (state.match.phase !== 'playing' && state.match.phase !== 'kickoff') return;
  ctx.save();
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('Shift: Sprint  Space/C: Umpan  Tahan X: Tembak  Klik: Umpan/Tembak', W - 20, H - 56);
  if (state.passFlash > 0) {
    ctx.globalAlpha = Math.min(1, state.passFlash * 4);
    ctx.fillStyle = '#9be39b';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('UMPAN!', W - 20, H - 80);
    ctx.globalAlpha = 1;
  }
  if (state.shotFlash > 0) {
    ctx.globalAlpha = Math.min(1, state.shotFlash * 4);
    ctx.fillStyle = '#ffd86a';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('TEMBAK!', W - 20, H - 102);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawShotCharge(ctx, state) {
  if (state.shotCharge <= 0) return;
  const p = getPlayerById(state, state.controlledId);
  if (!p) return;
  const w = 150;
  const h = 14;
  const x = p.x - w / 2;
  const y = p.y - 42;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.58)';
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  const ratio = clamp(state.shotCharge, 0, 1);
  const r = Math.floor(120 + 135 * ratio);
  const g = Math.floor(220 - 120 * ratio);
  ctx.fillStyle = `rgb(${r},${g},50)`;
  roundRect(ctx, x + 2, y + 2, (w - 4) * ratio, h - 4, 5);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 6);
  ctx.stroke();
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POWER TEMBAK', p.x, y + h / 2 + 0.5);
  ctx.restore();
}

function drawGoalOverlay(ctx, state) {
  if (state.match.messageTimer <= 0) return;
  const cx = W / 2;
  const cy = H / 2;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // big GOAL text
  ctx.font = 'bold 108px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillText('GOOOL!', cx + 5, cy + 5);
  ctx.fillStyle = '#fff86a';
  ctx.fillText('GOOOL!', cx, cy);

  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  const team = state.match.goalTeam === 'home' ? TEAM_HOME : TEAM_AWAY;
  ctx.fillText(team.name, cx, cy + 64);

  // crowd-roar banner
  const bw = 500;
  const bh = 48;
  const by = cy + 98;
  ctx.fillStyle = 'rgba(255,112,67,0.96)';
  roundRect(ctx, cx - bw / 2, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,248,106,0.9)';
  ctx.lineWidth = 2;
  roundRect(ctx, cx - bw / 2, by, bw, bh, 12);
  ctx.stroke();
  ctx.fillStyle = '#fff8e6';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('PENONTON BERGEMURUH!', cx, by + bh / 2 - 1);
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText('SORAK-SORAI KAMPUNG', cx, by + bh + 16);

  ctx.restore();
}

function drawKickoffOverlay(ctx, state) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 38px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillText(state.match.message || 'KICKOFF!', W / 2 + 2, H / 2 - 122);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(state.match.message || 'KICKOFF!', W / 2, H / 2 - 124);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#e8f5e8';
  ctx.fillText('WASD gerak | Shift lari | Space umpan | Tahan X tembak | Klik arah', W / 2, H / 2 - 88);
  ctx.restore();
}

function drawTitleScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 18, 8, 0.56)';
  ctx.fillRect(0, 0, W, H);

  // card
  const cw = 780;
  const ch = 430;
  const cx = W / 2 - cw / 2;
  const cy = H / 2 - ch / 2 - 10;
  roundRect(ctx, cx, cy, cw, ch, 16);
  ctx.fillStyle = 'rgba(14, 34, 16, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4d35e';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('LIGA KAMPUNG ORIGINAL', W / 2, cy + 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('SEPAK TANGKIS', W / 2, cy + 112);
  ctx.fillStyle = '#9be39b';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('LEAGUE', W / 2, cy + 154);

  // team badges
  drawBadge(ctx, W / 2 - 175, cy + 218, TEAM_HOME, 'KANDANG');
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('VS', W / 2, cy + 218);
  drawBadge(ctx, W / 2 + 175, cy + 218, TEAM_AWAY, 'TAMU');

  ctx.fillStyle = '#eaf6ea';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('5v5 Arcade Football  •  2 x 45 menit (dipadatkan)  •  WASD/Mouse', W / 2, cy + 294);

  // start prompt
  const pulse = 0.7 + 0.3 * Math.sin((state.time || 0) * 3.2);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#fff86a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER atau KLIK untuk mulai', W / 2, cy + 354);
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#b9d6b9';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Umpan: Space/C  •  Tembak: tahan X/V  •  Sprint: Shift  •  Klik: umpan/tembak  •  Pause: P/Esc', W / 2, cy + 392);
  ctx.restore();
}

function drawBadge(ctx, x, y, team, label) {
  ctx.save();
  roundRect(ctx, x - 112, y - 36, 224, 72, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = team.shirt;
  ctx.lineWidth = 3;
  ctx.stroke();
  // shirt icon
  ctx.fillStyle = team.shirt;
  roundRect(ctx, x - 92, y - 18, 36, 36, 6);
  ctx.fill();
  ctx.fillStyle = team.shirt2;
  ctx.fillRect(x - 92, y - 3, 36, 6);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.short, x - 74, y);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(team.name, x - 46, y - 6);
  ctx.fillStyle = '#cfe3cf';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(label, x - 46, y + 14);
  ctx.restore();
}

function drawPauseScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 260, H / 2 - 90, 520, 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('JEDA', W / 2, H / 2 - 20);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#dcefdc';
  ctx.fillText('Tekan P / Esc / Enter untuk lanjut', W / 2, H / 2 + 38);
  ctx.restore();
}

function drawHalftimeScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, H / 2 - 160, 660, 320);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4d35e';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('TURUN MINUM', W / 2, H / 2 - 112);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(`${TEAM_HOME.short}  ${state.match.stats.scoreHome} - ${state.match.stats.scoreAway}  ${TEAM_AWAY.short}`, W / 2, H / 2 - 44);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#dcefdc';
  const shots = state.match.stats.shots;
  const poss = possessionPct(state);
  ctx.fillText(`Tembakan: ${shots.home} - ${shots.away}    |    Umpan: ${state.match.stats.passes.home} - ${state.match.stats.passes.away}`, W / 2, H / 2 + 10);
  ctx.fillText(`Penguasaan bola: ${poss.home}% - ${poss.away}%`, W / 2, H / 2 + 42);
  ctx.fillStyle = '#9be39b';
  ctx.fillText('Babak kedua segera dimulai...', W / 2, H / 2 + 92);
  ctx.restore();
}

function drawFullTimeScreen(ctx, state) {
  const m = state.match;
  const totalPoss = m.stats.possession.home + m.stats.possession.away;
  const homePoss = totalPoss > 0 ? Math.round((m.stats.possession.home / totalPoss) * 100) : 50;
  const awayPoss = 100 - homePoss;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.58)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 460, H / 2 - 255, 920, 510);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4d35e';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('FULL TIME  ·  LIGA SEPAK TANGKIS', W / 2, H / 2 - 212);

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`${TEAM_HOME.name}   vs   ${TEAM_AWAY.name}`, W / 2, H / 2 - 172);

  ctx.font = 'bold 86px system-ui, sans-serif';
  ctx.fillText(`${m.stats.scoreHome} - ${m.stats.scoreAway}`, W / 2, H / 2 - 100);

  // result label
  let result = 'SERI!';
  if (m.stats.scoreHome > m.stats.scoreAway) result = 'RW 04 MERAH MENANG!';
  else if (m.stats.scoreAway > m.stats.scoreHome) result = 'RT 07 BIRU MENANG!';
  ctx.fillStyle = '#9be39b';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(result, W / 2, H / 2 - 40);

  // stat bars
  const barW = 520;
  const barX = W / 2 - barW / 2;
  const labelY = H / 2 + 14;
  drawStatRow(ctx, barX, labelY, barW, 'TEMBAKAN  (SHOTS)', m.stats.shots.home, m.stats.shots.away, `${m.stats.shots.home}`, `${m.stats.shots.away}`);
  drawStatRow(ctx, barX, labelY + 56, barW, 'PENGUASAAN BOLA  (POSSESSION)', homePoss, awayPoss, `${homePoss}%`, `${awayPoss}%`);
  drawStatRow(ctx, barX, labelY + 112, barW, 'UMPAN  (PASSES)', m.stats.passes.home, m.stats.passes.away, `${m.stats.passes.home}`, `${m.stats.passes.away}`);

  // goal list
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3cf';
  ctx.textAlign = 'center';
  if (m.stats.goals.length > 0) {
    const goalsText = m.stats.goals.map(g => `${g.minute}' ${g.team === 'home' ? TEAM_HOME.short : TEAM_AWAY.short}`).join('   ');
    ctx.fillText('Gol: ' + goalsText, W / 2, H / 2 + 182);
  } else {
    ctx.fillText('Belum ada gol - pertahanan rapat!', W / 2, H / 2 + 182);
  }

  ctx.fillStyle = '#fff86a';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER atau KLIK untuk main lagi', W / 2, H / 2 + 220);
  ctx.restore();
}

function drawStatRow(ctx, x, y, w, label, homeVal, awayVal, homeText, awayText) {
  ctx.save();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3cf';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W / 2, y);
  drawStatBar(ctx, x, y + 14, w, 18, homeVal, awayVal, TEAM_HOME.shirt, TEAM_AWAY.shirt, homeText, awayText);
  ctx.restore();
}

function drawStatBar(ctx, x, y, w, h, homeVal, awayVal, homeColor, awayColor, homeText, awayText) {
  const total = Math.max(1, homeVal + awayVal);
  const ratio = clamp(homeVal / total, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  const homeW = Math.max(2, (w - 4) * ratio);
  ctx.fillStyle = homeColor;
  roundRect(ctx, x + 2, y + 2, homeW, h - 4, 5);
  ctx.fill();
  ctx.fillStyle = awayColor;
  roundRect(ctx, x + 2 + homeW, y + 2, Math.max(2, (w - 4) - homeW), h - 4, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 6);
  ctx.stroke();
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(homeText, x + 8, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(awayText, x + w - 8, y + h / 2 + 0.5);
}

function panel(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = 'rgba(14, 34, 16, 0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
