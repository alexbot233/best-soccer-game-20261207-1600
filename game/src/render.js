// Full canvas renderer for Sepak Tangkis League.
// Draws pitch, players, ball, HUD, overlays, and effects.

import { W, H, PITCH, COLORS, TEAM_HOME, TEAM_AWAY, MATCH } from './config.js';
import { drawPitch } from './pitch.js';
import { allPlayers, playersOf, getPlayerById } from './entities.js';
import { matchClockLabel, matchMinute } from './match.js';
import { drawParticles, shakeOffset } from './particles.js';
import { clamp, dist } from './math.js';

export function drawScene(ctx, state) {
  const shake = shakeOffset(state.fx || { shakeTime: 0, shakeMag: 0 });
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.translate(shake.x, shake.y);

  drawPitch(ctx, state);
  drawGoalNets(ctx);
  drawBallTrail(ctx, state);
  drawPassLane(ctx, state);
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  drawSelectionRing(ctx, state);
  drawParticles(ctx, state.fx || { pieces: [], flash: 0, shakeTime: 0 });

  ctx.restore();

  // HUD in screen space (no shake)
  drawHUD(ctx, state);
  drawOverlays(ctx, state);
}

// ---------------------------------------------------------------------------
// Goal nets (extra depth over pitch goals for visual pop)
// ---------------------------------------------------------------------------

function drawGoalNets(ctx) {
  // Left goal net interior shadow
  netShade(ctx, PITCH.left - PITCH.goalDepth, PITCH.goalTop, PITCH.goalDepth, PITCH.goalBottom - PITCH.goalTop);
  netShade(ctx, PITCH.right, PITCH.goalTop, PITCH.goalDepth, PITCH.goalBottom - PITCH.goalTop);
}

function netShade(ctx, x, y, w, h) {
  const g = ctx.createLinearGradient(x, y, x + w, y);
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  // diagonal mesh
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (let i = -h; i < w + h; i += 8) {
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + h, y + h);
    ctx.stroke();
  }
  for (let i = -h; i < w + h; i += 8) {
    ctx.beginPath();
    ctx.moveTo(x + i + h, y);
    ctx.lineTo(x + i, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Ball
// ---------------------------------------------------------------------------

function drawBallTrail(ctx, state) {
  const ball = state.ball;
  if (!ball || !ball.trail || ball.trail.length < 2) return;
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i];
    const a = (i / ball.trail.length) * 0.18;
    const r = ball.r * (0.5 + (i / ball.trail.length) * 0.5);
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  if (!b) return;
  const loft = b.loft || 0;
  const shadowScale = 1 + loft * 0.035;
  const shadowAlpha = clamp(0.28 - loft * 0.008, 0.08, 0.28);
  const sr = b.r * shadowScale;

  // shadow
  ctx.fillStyle = `rgba(0,0,0,${shadowAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(b.x + loft * 0.3, b.y + loft * 0.35, sr + 2, sr * 0.7 + 1, 0, 0, Math.PI * 2);
  ctx.fill();

  // ball body
  const by = b.y - loft;
  const grad = ctx.createRadialGradient(b.x - b.r * 0.35, by - b.r * 0.35, b.r * 0.2, b.x, by, b.r + 1);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.7, '#f1f1ea');
  grad.addColorStop(1, '#cfcfc4');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(b.x, by, b.r, 0, Math.PI * 2);
  ctx.fill();

  // pentagon pattern (simple)
  ctx.save();
  ctx.translate(b.x, by);
  const rot = (b.x + b.y) * 0.05;
  ctx.rotate(rot);
  ctx.strokeStyle = 'rgba(60,60,60,0.55)';
  ctx.lineWidth = 1;
  ctx.fillStyle = 'rgba(50,50,50,0.75)';
  // center pentagon
  polygon(ctx, 0, 0, b.r * 0.42, 5);
  ctx.fill();
  // small outer marks
  for (let i = 0; i < 5; i++) {
    const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
    const x1 = Math.cos(a) * b.r * 0.42;
    const y1 = Math.sin(a) * b.r * 0.42;
    const x2 = Math.cos(a) * b.r * 0.88;
    const y2 = Math.sin(a) * b.r * 0.88;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();

  // outline
  ctx.strokeStyle = 'rgba(80,80,70,0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(b.x, by, b.r, 0, Math.PI * 2);
  ctx.stroke();

  // highlight when lofted
  if (loft > 2) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(b.x - b.r * 0.25, by - b.r * 0.25, b.r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
}

function polygon(ctx, x, y, r, sides) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Pass lane / aim hint
// ---------------------------------------------------------------------------

function drawPassLane(ctx, state) {
  const m = state.match;
  if (!m || m.phase !== 'playing') return;
  const controlled = getPlayerById(state, state.controlledId);
  if (!controlled) return;
  const ball = state.ball;
  const hasBall = ball.owner === controlled.id;

  // Show pass lane hint to best teammate when we own the ball.
  if (hasBall) {
    const target = bestPassHint(state, controlled);
    if (target) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(controlled.x, controlled.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // target marker
      ctx.strokeStyle = 'rgba(255,255,180,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.r + 7, 0, Math.PI * 2);
      ctx.stroke();

      // little arrow head
      const ang = Math.atan2(target.y - controlled.y, target.x - controlled.x);
      const ax = target.x - Math.cos(ang) * (target.r + 10);
      const ay = target.y - Math.sin(ang) * (target.r + 10);
      ctx.fillStyle = 'rgba(255,255,180,0.75)';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - Math.cos(ang - 0.45) * 10, ay - Math.sin(ang - 0.45) * 10);
      ctx.lineTo(ax - Math.cos(ang + 0.45) * 10, ay - Math.sin(ang + 0.45) * 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Shooting aim line when charging
  if (state.shotCharge > 0.02 && hasBall) {
    const power = clamp(state.shotCharge, 0, 1);
    const goalX = controlled.team === 'home' ? PITCH.right : PITCH.left;
    const goalY = PITCH.midY + clamp((controlled.y - PITCH.midY) * 0.25, -45, 45);
    ctx.save();
    ctx.strokeStyle = `rgba(255, ${Math.floor(220 - power * 140)}, 80, ${0.35 + power * 0.35})`;
    ctx.lineWidth = 2 + power * 2;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.moveTo(controlled.x, controlled.y);
    ctx.lineTo(goalX - (controlled.team === 'home' ? 12 : -12), goalY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // pass flash indicator
  if (state.passFlash > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(state.passFlash / 0.2, 0, 1) * 0.4;
    ctx.fillStyle = '#fff7a8';
    ctx.beginPath();
    ctx.arc(controlled.x, controlled.y, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function bestPassHint(state, passer) {
  const mates = playersOf(state, passer.team).filter(p => p.id !== passer.id);
  let best = null;
  let bestScore = -Infinity;
  const forward = passer.team === 'home' ? 1 : -1;
  for (const m of mates) {
    const d = dist(passer.x, passer.y, m.x, m.y);
    if (d < 35 || d > 500) continue;
    const fwd = (m.x - passer.x) * forward;
    const open = opennessLocal(state, m, passer.team);
    const score = fwd * 0.8 + open * 120 - d * 0.1;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

function opennessLocal(state, player, team) {
  const opp = team === 'home' ? 'away' : 'home';
  let pressure = 0;
  for (const o of playersOf(state, opp)) {
    const d = dist(player.x, player.y, o.x, o.y);
    if (d < 130) pressure += (130 - d) / 130;
  }
  return 1 - clamp(pressure / 2, 0, 1);
}

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

function drawPlayers(ctx, state) {
  // Draw in y-order for simple depth.
  const list = allPlayers(state).slice().sort((a, b) => a.y - b.y);
  for (const p of list) {
    drawPlayer(ctx, state, p);
  }
}

function drawPlayer(ctx, state, p) {
  const kit = p.team === 'home' ? TEAM_HOME : TEAM_AWAY;
  const isControlled = state.controlledId === p.id;
  const isGK = p.isGK;

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + 4, p.r + 2, p.r * 0.6 + 1, 0, 0, Math.PI * 2);
  ctx.fill();

  // body (shirt)
  const main = isGK ? kit.keeper : kit.shirt;
  const alt = isGK ? kit.keeper2 : kit.shirt2;
  const grad = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.2, p.x, p.y, p.r);
  grad.addColorStop(0, lighten(main, 18));
  grad.addColorStop(1, alt);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  ctx.fill();

  // shorts trim (small arc at bottom)
  ctx.strokeStyle = kit.shorts;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r - 2, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();

  // outline
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  ctx.stroke();

  // direction indicator (small nose / foot direction)
  const fx = Math.cos(p.facing) * (p.r + 3);
  const fy = Math.sin(p.facing) * (p.r + 3);
  ctx.fillStyle = kit.skin;
  ctx.beginPath();
  ctx.arc(p.x + fx, p.y + fy, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // number
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const num = roleNumber(p.role, p.isGK);
  ctx.fillText(String(num), p.x, p.y + 1);

  // GK gloves marker
  if (isGK) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r - 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // stamina pip for controlled player
  if (isControlled) {
    drawStaminaRing(ctx, p);
  }
}

function drawStaminaRing(ctx, p) {
  const ratio = clamp(p.stamina / 100, 0, 1);
  const r = p.r + 6;
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, -Math.PI / 2, Math.PI * 1.5);
  ctx.stroke();

  const col = ratio > 0.45 ? '#7ef57e' : ratio > 0.2 ? '#ffd36a' : '#ff6a5a';
  ctx.strokeStyle = col;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
  ctx.stroke();
  ctx.restore();
}

function roleNumber(role, isGK) {
  if (isGK) return 1;
  switch (role) {
    case 'LB': return 2;
    case 'RB': return 3;
    case 'CB': return 4;
    case 'CM': return 6;
    case 'ST': return 9;
    case 'LW': return 7;
    case 'RW': return 11;
    default: return 8;
  }
}

function lighten(hex, amt) {
  // simple hex lighten
  const c = hex.replace('#', '');
  if (c.length !== 6) return hex;
  const num = parseInt(c, 16);
  let r = Math.min(255, ((num >> 16) & 0xff) + amt);
  let g = Math.min(255, ((num >> 8) & 0xff) + amt);
  let b = Math.min(255, (num & 0xff) + amt);
  return `rgb(${r},${g},${b})`;
}

function drawSelectionRing(ctx, state) {
  const p = getPlayerById(state, state.controlledId);
  if (!p) return;
  const t = (state.time || 0);
  const pulse = 1 + Math.sin(t * 6) * 0.08;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 245, 120, 0.95)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r + 9 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  // small arrow above
  ctx.fillStyle = 'rgba(255,245,120,0.95)';
  const ay = p.y - p.r - 16 - Math.sin(t * 6) * 2;
  ctx.beginPath();
  ctx.moveTo(p.x, ay + 7);
  ctx.lineTo(p.x - 5, ay);
  ctx.lineTo(p.x + 5, ay);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

function drawHUD(ctx, state) {
  const m = state.match;
  if (!m) return;
  drawScoreboard(ctx, state);
  drawTicker(ctx, state);
  drawStaminaBar(ctx, state);
  drawMinimapHint(ctx, state);
}

function drawScoreboard(ctx, state) {
  const m = state.match;
  const s = m.stats;
  const x = W / 2;
  const y = 10;
  const w = 420;
  const h = 54;

  ctx.save();
  roundRect(ctx, x - w / 2, y, w, h, 10);
  ctx.fillStyle = 'rgba(10, 24, 12, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Team left (home)
  ctx.fillStyle = TEAM_HOME.shirt;
  roundRect(ctx, x - w / 2 + 8, y + 8, 18, 38, 4);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(TEAM_HOME.short, x - w / 2 + 32, y + 18);
  ctx.fillStyle = '#dbe9d8';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('RW 04 Merah', x - w / 2 + 32, y + 38);

  // Team right (away)
  ctx.fillStyle = TEAM_AWAY.shirt;
  roundRect(ctx, x + w / 2 - 26, y + 8, 18, 38, 4);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(TEAM_AWAY.short, x + w / 2 - 32, y + 18);
  ctx.fillStyle = '#dbe9d8';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('RT 07 Biru', x + w / 2 - 32, y + 38);

  // Score
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(`${s.scoreHome} - ${s.scoreAway}`, x, y + 23);

  // Clock / phase
  const min = matchMinute(m);
  const phaseLabel = m.phase === 'halftime' ? 'HT' : (m.phase === 'fulltime' ? 'FT' : (m.phase === 'kickoff' ? 'KO' : (m.half === 1 ? "1H" : "2H")));
  ctx.fillStyle = '#f6e27a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(`${phaseLabel}  ${String(min).padStart(2, '0')}'`, x, y + 45);

  ctx.restore();
}

function drawTicker(ctx, state) {
  const m = state.match;
  if (!m) return;
  const text = m.tickerCurrent || '';
  if (!text) return;

  const y = H - 34;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 24, 12, 0.72)';
  roundRect(ctx, 160, y, W - 320, 24, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#f3f8e8';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, y + 12);
  ctx.restore();
}

function drawStaminaBar(ctx, state) {
  const p = getPlayerById(state, state.controlledId);
  if (!p) return;
  const m = state.match;
  if (!m || m.phase === 'title' || m.phase === 'fulltime') return;

  const w = 180;
  const h = 14;
  const x = 26;
  const y = H - 58;
  const ratio = clamp(p.stamina / 100, 0, 1);

  ctx.save();
  ctx.fillStyle = 'rgba(10,24,12,0.72)';
  roundRect(ctx, x - 6, y - 18, w + 12, h + 28, 8);
  ctx.fill();

  ctx.fillStyle = '#dcead8';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`STAMINA  ${p.role}`, x, y - 14);

  // bar bg
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();

  // fill
  const col = ratio > 0.45 ? '#57d96a' : ratio > 0.2 ? '#f2c14f' : '#ef5a4a';
  ctx.fillStyle = col;
  roundRect(ctx, x, y, w * ratio, h, 6);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 6);
  ctx.stroke();
  ctx.restore();
}

function drawMinimapHint(ctx, state) {
  const m = state.match;
  if (!m || m.phase !== 'playing') return;
  // Show controls hint in corner
  ctx.save();
  ctx.fillStyle = 'rgba(10,24,12,0.55)';
  roundRect(ctx, W - 252, H - 60, 230, 48, 8);
  ctx.fill();
  ctx.fillStyle = '#d7e8d2';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('WASD/Arrows: gerak   Shift: lari', W - 242, H - 52);
  ctx.fillText('Space/C: umpan   Tahan X/V: tendang', W - 242, H - 36);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Overlays
// ---------------------------------------------------------------------------

function drawOverlays(ctx, state) {
  const m = state.match;
  if (!m) return;

  if (m.phase === 'title') {
    drawTitleOverlay(ctx, state);
    return;
  }
  if (m.phase === 'paused') {
    drawPauseOverlay(ctx, state);
    return;
  }
  if (m.phase === 'halftime') {
    drawHalftimeOverlay(ctx, state);
    return;
  }
  if (m.phase === 'fulltime') {
    drawFulltimeOverlay(ctx, state);
    return;
  }
  if (m.phase === 'goal') {
    drawGoalOverlay(ctx, state);
    return;
  }
  if (m.phase === 'kickoff') {
    drawKickoffOverlay(ctx, state);
    return;
  }
}

function drawTitleOverlay(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 8, 0.48)';
  ctx.fillRect(0, 0, W, H);

  // Main panel
  const pw = 760;
  const ph = 420;
  const px = (W - pw) / 2;
  const py = (H - ph) / 2 - 10;
  roundRect(ctx, px, py, pw, ph, 18);
  ctx.fillStyle = 'rgba(12, 34, 14, 0.90)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f7e36a';
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.fillText('SEPAK TANGKIS', W / 2, py + 84);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('LIGA KAMPUNG 5v5', W / 2, py + 132);

  // Teams
  drawTeamBadge(ctx, W / 2 - 170, py + 205, TEAM_HOME, 'RW 04 MERAH', 'Kandang');
  ctx.fillStyle = '#f0f5ea';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('VS', W / 2, py + 205);
  drawTeamBadge(ctx, W / 2 + 170, py + 205, TEAM_AWAY, 'RT 07 BIRU', 'Tandang');

  // Instructions
  ctx.fillStyle = '#dbead8';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('WASD / Arrow: Gerak    Shift: Sprint (stamina)', W / 2, py + 292);
  ctx.fillText('Space / C: Umpan lead pass    Tahan X / V: Tembak (charge)', W / 2, py + 320);
  ctx.fillText('Klik mouse: umpan / tembak ke arah kursor / ganti pemain', W / 2, py + 348);

  // Start prompt
  const pulse = 0.7 + 0.3 * (0.5 + 0.5 * Math.sin((state.time || 0) * 3.2));
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#fff08a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER atau KLIK untuk mulai', W / 2, py + 392);
  ctx.globalAlpha = 1;

  ctx.restore();
}

function drawTeamBadge(ctx, x, y, kit, name, label) {
  ctx.save();
  // shirt icon
  ctx.fillStyle = kit.shirt;
  roundRect(ctx, x - 60, y - 30, 36, 36, 8);
  ctx.fill();
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(x - 52, y - 2, 20, 8);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x - 60, y - 30, 36, 36, 8);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(name, x - 16, y - 10);
  ctx.fillStyle = '#cfe0cb';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(label, x - 16, y + 10);
  ctx.restore();
}

function drawPauseOverlay(ctx, state) {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 220, H / 2 - 90, 440, 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff08a';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('JEDA', W / 2, H / 2 - 28);
  ctx.fillStyle = '#e8f2e4';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Tekan P / Esc / Enter untuk lanjut', W / 2, H / 2 + 22);
  ctx.fillText('Klik juga bisa melanjutkan', W / 2, H / 2 + 52);
  ctx.restore();
}

function drawKickoffOverlay(ctx, state) {
  const m = state.match;
  ctx.save();
  const alpha = clamp(m.messageTimer / 0.4, 0, 1);
  ctx.globalAlpha = 0.9;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10, 24, 12, 0.55)';
  roundRect(ctx, W / 2 - 180, H / 2 - 120, 360, 74, 12);
  ctx.fill();
  ctx.fillStyle = '#fff6a6';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(m.message || 'KICKOFF!', W / 2, H / 2 - 96);
  ctx.fillStyle = '#e6f0e2';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(m.subMessage || '', W / 2, H / 2 - 66);
  ctx.restore();
}

function drawGoalOverlay(ctx, state) {
  const m = state.match;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // big GOAL text
  const pulse = 1 + Math.sin((state.time || 0) * 10) * 0.04;
  ctx.save();
  ctx.translate(W / 2, H / 2 - 70);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = 'rgba(10, 24, 12, 0.45)';
  roundRect(ctx, -260, -58, 520, 116, 18);
  ctx.fill();
  ctx.fillStyle = '#ffe86b';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('GOOOL!', 0, 6);
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(m.subMessage || '', W / 2, H / 2 + 20);

  // scoreline
  ctx.fillStyle = '#dff0da';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(`${TEAM_HOME.short} ${m.stats.scoreHome} - ${m.stats.scoreAway} ${TEAM_AWAY.short}`, W / 2, H / 2 + 54);

  ctx.restore();
}

function drawHalftimeOverlay(ctx, state) {
  const m = state.match;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 280, H / 2 - 130, 560, 260);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f7e36a';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText('BABAK PERTAMA', W / 2, H / 2 - 72);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(`${TEAM_HOME.name}  ${m.stats.scoreHome} - ${m.stats.scoreAway}  ${TEAM_AWAY.name}`, W / 2, H / 2 - 12);

  ctx.fillStyle = '#d8e8d4';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(`Tembakan: ${m.stats.shots.home} - ${m.stats.shots.away}`, W / 2, H / 2 + 34);
  const pos = possessionPct(m.stats);
  ctx.fillText(`Penguasaan: ${pos.home}% - ${pos.away}%`, W / 2, H / 2 + 62);
  ctx.fillStyle = '#ffeaa0';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Babak kedua segera dimulai... sisi berganti!', W / 2, H / 2 + 100);
  ctx.restore();
}

function drawFulltimeOverlay(ctx, state) {
  const m = state.match;
  const s = m.stats;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.50)';
  ctx.fillRect(0, 0, W, H);

  const pw = 680;
  const ph = 440;
  const px = (W - pw) / 2;
  const py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f7e36a';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('FULL TIME', W / 2, py + 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`${TEAM_HOME.name}  vs  ${TEAM_AWAY.name}`, W / 2, py + 112);

  // Score big
  ctx.fillStyle = '#fffef2';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText(`${s.scoreHome} - ${s.scoreAway}`, W / 2, py + 178);

  // Result line
  ctx.fillStyle = '#bfe8b8';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(m.subMessage || '', W / 2, py + 228);

  // Stats
  const pos = possessionPct(s);
  const statsY = py + 275;
  ctx.fillStyle = '#e3efe0';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(`Tembakan:  ${s.shots.home}  -  ${s.shots.away}`, W / 2, statsY);
  ctx.fillText(`Penguasaan Bola:  ${pos.home}%  -  ${pos.away}%`, W / 2, statsY + 32);
  ctx.fillText(`Umpan:  ${s.passes.home}  -  ${s.passes.away}`, W / 2, statsY + 64);

  // Goal list
  const goals = (s.goals || []).slice(-5);
  if (goals.length > 0) {
    ctx.fillStyle = '#d0dccd';
    ctx.font = '14px system-ui, sans-serif';
    const line = goals.map(g => `${g.minute}' ${g.team === 'home' ? TEAM_HOME.short : TEAM_AWAY.short}`).join('   ');
    ctx.fillText(`Gol: ${line}`, W / 2, statsY + 98);
  }

  ctx.fillStyle = '#ffeaa0';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER atau KLIK untuk main lagi', W / 2, py + ph - 36);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Shared drawing helpers
// ---------------------------------------------------------------------------

function panel(ctx, x, y, w, h) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = 'rgba(12, 34, 14, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function possessionPct(stats) {
  const h = stats.possession.home || 0;
  const a = stats.possession.away || 0;
  const total = h + a;
  if (total <= 0.01) return { home: 50, away: 50 };
  const hp = Math.round((h / total) * 100);
  return { home: hp, away: 100 - hp };
}
