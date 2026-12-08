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
  ctx.strokeStyle = 'rgba(255,248,106,0.5)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(155,227,155,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(target.x, target.y, target.r + 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBallTrail(ctx, ball) {
  const t = ball.trail;
  if (t.length < 2) return;
  for (let i = 0; i < t.length; i++) {
    const p = t[i];
    const a = (i / t.length) * 0.18;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, ball.r * (0.5 + (i/t.length)*0.5), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx, ball) {
  const x = ball.x;
  const y = ball.y;
  const r = ball.r;
  const loft = ball.loft || 0;

  // shadow
  ctx.fillStyle = COLORS.shadow;
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 3 + loft * 0.2, r * (1 + loft * 0.01), r * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();

  const by = y - loft * 0.6;

  // ball body
  ctx.fillStyle = '#f7f7f2';
  ctx.beginPath();
  ctx.arc(x, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#444';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // simple pentagon pattern
  ctx.fillStyle = '#3a3a3a';
  drawPentagon(ctx, x, by, r * 0.45);
  // small side patches
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * r * 0.72, by + Math.sin(a) * r * 0.72, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // highlight
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(x - r * 0.3, by - r * 0.3, r * 0.28, 0, Math.PI * 2);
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
  const list = allPlayers(state).slice().sort((a,b) => a.y - b.y);
  for (const p of list) {
    drawPlayer(ctx, state, p);
  }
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
  const legSpread = 4;
  ctx.beginPath();
  ctx.moveTo(x - legSpread, y + 2);
  ctx.lineTo(x - legSpread - 2, y + r - 1);
  ctx.moveTo(x + legSpread, y + 2);
  ctx.lineTo(x + legSpread + 2, y + r - 1);
  ctx.stroke();

  // socks/shoes
  ctx.strokeStyle = '#eee';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - legSpread - 1, y + r - 5);
  ctx.lineTo(x - legSpread - 2, y + r - 1);
  ctx.moveTo(x + legSpread + 1, y + r - 5);
  ctx.lineTo(x + legSpread + 2, y + r - 1);
  ctx.stroke();

  // shorts
  ctx.fillStyle = kit.shorts;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, r * 0.72, r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // shirt body
  const shirt = p.isGK ? kit.keeper : kit.shirt;
  const shirt2 = p.isGK ? kit.keeper2 : kit.shirt2;
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.arc(x, y - 3, r * 0.78, 0, Math.PI * 2);
  ctx.fill();

  // shirt stripe
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y - 3, r * 0.78, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = shirt2;
  ctx.fillRect(x - r, y - 6, r * 2, 5);
  ctx.restore();

  // outline
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y - 3, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();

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

  // direction dot (tiny nose/face direction)
  const dx = Math.cos(p.facing) * r * 0.18;
  const dy = Math.sin(p.facing) * r * 0.18;
  ctx.fillStyle = '#2b1b10';
  ctx.beginPath();
  ctx.arc(x + dx, y - r * 0.52 + dy * 0.3, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // role label for controlled player or GK
  if (isControlled || p.isGK) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.isGK ? 'GK' : p.role, x, y - 2);
  }

  // stamina pip for controlled
  if (isControlled) {
    const sw = 28;
    const sh = 4;
    const sx = x - sw / 2;
    const sy = y + r + 6;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(sx, sy, sw, sh);
    const ratio = clamp(p.stamina / 100, 0, 1);
    ctx.fillStyle = ratio > 0.35 ? '#7CFC6A' : '#ffcc55';
    ctx.fillRect(sx, sy, sw * ratio, sh);
  }
}

function drawScoreboard(ctx, state) {
  const m = state.match;
  const x = W / 2;
  const y = 6;
  const w = 620;
  const h = 64;

  ctx.save();
  // panel
  roundRect(ctx, x - w/2, y, w, h, 9);
  ctx.fillStyle = 'rgba(10, 24, 12, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const leftX = x - w/2;
  // home colour block + name
  ctx.fillStyle = TEAM_HOME.shirt;
  roundRect(ctx, leftX + 7, y + 8, 42, h - 16, 5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(TEAM_HOME.short, leftX + 28, y + h/2);

  // away colour block + name
  ctx.fillStyle = TEAM_AWAY.shirt;
  roundRect(ctx, x + w/2 - 49, y + 8, 42, h - 16, 5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(TEAM_AWAY.short, x + w/2 - 28, y + h/2);

  // full team names
  ctx.fillStyle = '#f6fbf6';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(TEAM_HOME.name, leftX + 58, y + h/2 - 5);
  ctx.textAlign = 'right';
  ctx.fillText(TEAM_AWAY.name, x + w/2 - 58, y + h/2 - 5);

  // score
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${m.stats.scoreHome}  -  ${m.stats.scoreAway}`, x, y + h/2 - 3);

  // clock, always visible under the score
  const clockLabel = formatMatchClock(state);
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = '#f4d35e';
  ctx.fillText(clockLabel, x, y + h - 10);

  // half label
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = '#d4e6d4';
  const halfLabel = state.match.half === 1 ? 'BABAK 1' : 'BABAK 2';
  ctx.fillText(halfLabel, x, y + 11);

  // small league tag
  ctx.textAlign = 'left';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(244,211,94,0.8)';
  ctx.fillText('LIGA KAMPUNG', leftX + 10, y + 11);

  ctx.restore();
}

function formatMatchClock(state) {
  const m = state.match;
  const baseMin = m.half === 1 ? 0 : 45;
  const totalSeconds = (m.clock / MATCH.halfSeconds) * (MATCH.minutesPerHalf * 60);
  const mins = baseMin + Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const displayMin = Math.min(mins, m.half === 1 ? 45 : 90);
  return `${String(displayMin).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
}

function drawTicker(ctx, state) {
  const text = state.match.tickerCurrent || '';
  if (!text) return;
  const y = H - 34;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 24, 12, 0.82)';
  ctx.fillRect(0, y, W, 34);
  ctx.fillStyle = '#f4d35e';
  ctx.fillRect(0, y, 6, 34);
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
  const w = 220;
  const h = 16;
  const x = 24;
  const y = H - 64;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  const ratio = clamp(p.stamina / 100, 0, 1);
  const color = ratio > 0.4 ? '#63d471' : (ratio > 0.2 ? '#f2c94c' : '#eb5757');
  ctx.fillStyle = color;
  roundRect(ctx, x + 2, y + 2, (w - 4) * ratio, h - 4, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 6);
  ctx.stroke();
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillStyle = '#f6fbf6';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('STAMINA', x + 8, y + h/2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(p.stamina)}`, x + w - 8, y + h/2 + 0.5);
  ctx.restore();
}

function drawControlsHint(ctx, state) {
  if (state.match.phase !== 'playing' && state.match.phase !== 'kickoff') return;
  ctx.save();
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('Shift: Sprint  Space/C: Umpan  Tahan X: Tembak  Klik: Umpan/Tembak ke kursor', W - 20, H - 56);
  if (state.passFlash > 0) {
    ctx.globalAlpha = Math.min(1, state.passFlash * 4);
    ctx.fillStyle = '#9be39b';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('UMPAN!', W - 20, H - 78);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawShotCharge(ctx, state) {
  if (state.shotCharge <= 0) return;
  const p = getPlayerById(state, state.controlledId);
  if (!p) return;
  const w = 140;
  const h = 12;
  const x = p.x - w/2;
  const y = p.y - 38;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  // gradient-like by segments
  const ratio = clamp(state.shotCharge, 0, 1);
  const r = Math.floor(255 * ratio);
  const g = Math.floor(200 * (1 - ratio * 0.5));
  ctx.fillStyle = `rgb(${r},${g},60)`;
  roundRect(ctx, x + 2, y + 2, (w - 4) * ratio, h - 4, 4);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 5);
  ctx.stroke();
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POWER', p.x, y + h/2 + 0.5);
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
  ctx.font = 'bold 104px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillText('GOOOL!', cx + 5, cy + 5);
  ctx.fillStyle = '#fff86a';
  ctx.fillText('GOOOL!', cx, cy);

  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  const team = state.match.goalTeam === 'home' ? TEAM_HOME : TEAM_AWAY;
  ctx.fillText(team.name, cx, cy + 62);

  // crowd-roar banner
  const bw = 470;
  const bh = 46;
  const by = cy + 96;
  ctx.fillStyle = 'rgba(255,112,67,0.96)';
  roundRect(ctx, cx - bw/2, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,248,106,0.9)';
  ctx.lineWidth = 2;
  roundRect(ctx, cx - bw/2, by, bw, bh, 12);
  ctx.stroke();
  ctx.fillStyle = '#fff8e6';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('PENONTON BERGEMURUH!', cx, by + bh/2 - 1);
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('SORAK-SORAI KAMPUNG', cx, by + bh + 15);

  ctx.restore();
}

function drawKickoffOverlay(ctx, state) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillText(state.match.message || 'KICKOFF!', W/2 + 2, H/2 - 120 + 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(state.match.message || 'KICKOFF!', W/2, H/2 - 120);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#e8f5e8';
  ctx.fillText('WASD gerak | Shift lari | Space umpan | Tahan X tembak | Klik arah', W/2, H/2 - 86);
  ctx.restore();
}

function drawTitleScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 18, 8, 0.55)';
  ctx.fillRect(0, 0, W, H);

  // card
  const cw = 760;
  const ch = 420;
  const cx = W/2 - cw/2;
  const cy = H/2 - ch/2 - 10;
  roundRect(ctx, cx, cy, cw, ch, 16);
  ctx.fillStyle = 'rgba(14, 34, 16, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4d35e';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('LIGA KAMPUNG ORIGINAL', W/2, cy + 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 62px system-ui, sans-serif';
  ctx.fillText('SEPAK TANGKIS', W/2, cy + 110);
  ctx.fillStyle = '#9be39b';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('LEAGUE', W/2, cy + 152);

  // team badges
  drawBadge(ctx, W/2 - 170, cy + 215, TEAM_HOME, 'KANDANG');
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('VS', W/2, cy + 215);
  drawBadge(ctx, W/2 + 170, cy + 215, TEAM_AWAY, 'TAMU');

  ctx.fillStyle = '#eaf6ea';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('5v5 Arcade Football  •  2 x 45 menit (dipadatkan)  •  WASD/Mouse', W/2, cy + 290);

  // start prompt
  const pulse = 0.7 + 0.3 * Math.sin(performance.now() / 300);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#fff86a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER atau KLIK untuk mulai', W/2, cy + 350);
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#b9d6b9';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Umpan: Space/C  •  Tembak: tahan X/V  •  Sprint: Shift  •  Klik: umpan/tembak  •  Pause: P/Esc', W/2, cy + 385);
  ctx.restore();
}

function drawBadge(ctx, x, y, team, label) {
  ctx.save();
  roundRect(ctx, x - 110, y - 36, 220, 72, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = team.shirt;
  ctx.lineWidth = 3;
  ctx.stroke();
  // shirt icon
  ctx.fillStyle = team.shirt;
  roundRect(ctx, x - 90, y - 18, 36, 36, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.short, x - 72, y);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(team.name, x - 44, y - 6);
  ctx.fillStyle = '#cfe3cf';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(label, x - 44, y + 14);
  ctx.restore();
}

function drawPauseScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('JEDA', W/2, H/2 - 20);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#dcefdc';
  ctx.fillText('Tekan P / Esc / Enter untuk lanjut', W/2, H/2 + 36);
  ctx.restore();
}

function drawHalftimeScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W/2 - 300, H/2 - 140, 600, 280);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4d35e';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('TURUN MINUM', W/2, H/2 - 90);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText(`${TEAM_HOME.short}  ${state.match.stats.scoreHome} - ${state.match.stats.scoreAway}  ${TEAM_AWAY.short}`, W/2, H/2 - 20);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#dcefdc';
  ctx.fillText(`Tembakan: ${state.match.stats.shots.home} - ${state.match.stats.shots.away}`, W/2, H/2 + 30);
  ctx.fillText('Babak kedua segera dimulai...', W/2, H/2 + 75);
  ctx.restore();
}

function drawFullTimeScreen(ctx, state) {
  const m = state.match;
  const totalPoss = m.stats.possession.home + m.stats.possession.away;
  const homePoss = totalPoss > 0 ? Math.round((m.stats.possession.home / totalPoss) * 100) : 50;
  const awayPoss = 100 - homePoss;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W/2 - 450, H/2 - 250, 900, 500);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4d35e';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('FULL TIME  ·  LIGA KAMPUNG', W/2, H/2 - 210);

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`${TEAM_HOME.name}   vs   ${TEAM_AWAY.name}`, W/2, H/2 - 168);

  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText(`${m.stats.scoreHome} - ${m.stats.scoreAway}`, W/2, H/2 - 98);

  // result label
  let result = 'SERI!';
  if (m.stats.scoreHome > m.stats.scoreAway) result = 'RW 04 MERAH MENANG!';
  else if (m.stats.scoreAway > m.stats.scoreHome) result = 'RT 07 BIRU MENANG!';
  ctx.fillStyle = '#9be39b';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(result, W/2, H/2 - 38);

  // stat bars
  const barW = 520;
  const barX = W/2 - barW/2;
  const labelY = H/2 + 18;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3cf';
  ctx.fillText('TEMBAKAN  (SHOTS)', W/2, labelY);
  drawStatBar(ctx, barX, labelY + 13, barW, 16, m.stats.shots.home, m.stats.shots.away,
    TEAM_HOME.shirt, TEAM_AWAY.shirt, `${m.stats.shots.home}`, `${m.stats.shots.away}`);

  ctx.fillStyle = '#cfe3cf';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('PENGUASAAN BOLA  (POSSESSION)', W/2, labelY + 56);
  drawStatBar(ctx, barX, labelY + 69, barW, 16, homePoss, awayPoss,
    TEAM_HOME.shirt, TEAM_AWAY.shirt, `${homePoss}%`, `${awayPoss}%`);

  // goal list
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3cf';
  if (m.stats.goals.length > 0) {
    const goalsText = m.stats.goals.map(g => `${g.minute}' ${g.team === 'home' ? TEAM_HOME.short : TEAM_AWAY.short}`).join('   ');
    ctx.fillText('Gol: ' + goalsText, W/2, H/2 + 150);
  } else {
    ctx.fillText('Belum ada gol - pertahanan rapat!', W/2, H/2 + 150);
  }

  ctx.fillStyle = '#fff86a';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER atau KLIK untuk main lagi', W/2, H/2 + 205);
  ctx.restore();
}

function drawStatBar(ctx, x, y, w, h, homeVal, awayVal, homeColor, awayColor, homeText, awayText) {
  const total = Math.max(1, homeVal + awayVal);
  const ratio = clamp(homeVal / total, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = homeColor;
  ctx.fillRect(x + 2, y + 2, Math.max(2, (w - 4) * ratio), h - 4);
  ctx.fillStyle = awayColor;
  ctx.fillRect(x + 2 + (w - 4) * ratio, y + 2, Math.max(2, (w - 4) * (1 - ratio)), h - 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 5);
  ctx.stroke();
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.fillText(homeText, x + 6, y + h/2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(awayText, x + w - 6, y + h/2 + 0.5);
  ctx.textAlign = 'center';
}

function panel(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = 'rgba(14, 34, 16, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w/2, h/2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
