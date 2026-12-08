// Draws the soccer pitch: grass stripes, lines, goals, ad boards.
// Pure rendering; no game state mutation.

import { W, H, PITCH, COLORS, AD_BOARDS, CROWD } from './config.js';

export function drawPitch(ctx, state) {
  // Outer background / kampung stands
  ctx.fillStyle = CROWD.stand;
  ctx.fillRect(0, 0, W, H);
  drawCrowd(ctx, state);

  // Ad boards around the pitch
  drawAdBoards(ctx);

  // Grass base
  ctx.fillStyle = COLORS.grassDark;
  ctx.fillRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);

  // Mowing stripes
  const stripeW = 70;
  for (let x = PITCH.left; x < PITCH.right; x += stripeW) {
    const i = Math.round((x - PITCH.left) / stripeW);
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.fillRect(x, PITCH.top, stripeW, PITCH.bottom - PITCH.top);
    }
  }

  // Subtle vertical grain
  ctx.fillStyle = 'rgba(0,0,0,0.02)';
  for (let y = PITCH.top; y < PITCH.bottom; y += 8) {
    ctx.fillRect(PITCH.left, y, PITCH.right - PITCH.left, 2);
  }

  // White lines
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';

  // Touchlines
  strokeRect(ctx, PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);

  // Halfway line
  line(ctx, PITCH.midX, PITCH.top, PITCH.midX, PITCH.bottom);

  // Center circle
  circle(ctx, PITCH.midX, PITCH.midY, PITCH.centerCircleR);
  dot(ctx, PITCH.midX, PITCH.midY, 4);

  // Penalty areas and goal areas (left)
  drawBox(ctx, PITCH.left, PITCH.penaltyBoxW, PITCH.penaltyBoxH);
  drawBox(ctx, PITCH.left, PITCH.goalBoxW, PITCH.goalBoxH);
  // Penalty spot left
  dot(ctx, PITCH.left + PITCH.penaltySpotX, PITCH.midY, 3);
  // Penalty arc left
  arcAroundSpot(ctx, PITCH.left + PITCH.penaltySpotX, PITCH.midY, PITCH.centerCircleR, PITCH.left + PITCH.penaltyBoxW, 1);

  // Right side
  drawBoxRight(ctx, PITCH.right, PITCH.penaltyBoxW, PITCH.penaltyBoxH);
  drawBoxRight(ctx, PITCH.right, PITCH.goalBoxW, PITCH.goalBoxH);
  dot(ctx, PITCH.right - PITCH.penaltySpotX, PITCH.midY, 3);
  arcAroundSpot(ctx, PITCH.right - PITCH.penaltySpotX, PITCH.midY, PITCH.centerCircleR, PITCH.right - PITCH.penaltyBoxW, -1);

  // Corner arcs
  const cr = 12;
  cornerArc(ctx, PITCH.left, PITCH.top, cr, 0, Math.PI / 2);
  cornerArc(ctx, PITCH.right, PITCH.top, cr, Math.PI / 2, Math.PI);
  cornerArc(ctx, PITCH.right, PITCH.bottom, cr, Math.PI, Math.PI * 1.5);
  cornerArc(ctx, PITCH.left, PITCH.bottom, cr, Math.PI * 1.5, Math.PI * 2);

  // Goals
  drawGoal(ctx, PITCH.left, -1);
  drawGoal(ctx, PITCH.right, 1);
}

function strokeRect(ctx, x, y, w, h) {
  ctx.strokeRect(x, y, w, h);
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function dot(ctx, x, y, r) {
  ctx.fillStyle = COLORS.line;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawBox(ctx, leftX, w, h) {
  const top = PITCH.midY - h / 2;
  ctx.strokeRect(leftX, top, w, h);
}

function drawBoxRight(ctx, rightX, w, h) {
  const top = PITCH.midY - h / 2;
  ctx.strokeRect(rightX - w, top, w, h);
}

function arcAroundSpot(ctx, sx, sy, r, boxEdgeX, dir) {
  // Draw the D arc outside the penalty box. dir=1 for left goal, -1 for right.
  // Clip by drawing arc only where it extends beyond the box.
  const startAngle = -Math.acos(Math.abs(boxEdgeX - sx) / r);
  const endAngle = Math.acos(Math.abs(boxEdgeX - sx) / r);
  ctx.beginPath();
  if (dir === 1) {
    ctx.arc(sx, sy, r, startAngle, endAngle);
  } else {
    ctx.arc(sx, sy, r, Math.PI - endAngle, Math.PI - startAngle);
  }
  ctx.stroke();
}

function cornerArc(ctx, x, y, r, a0, a1) {
  ctx.beginPath();
  ctx.arc(x, y, r, a0, a1);
  ctx.stroke();
}

function drawGoal(ctx, xLine, dir) {
  // dir -1 = left goal (extends left), dir 1 = right goal (extends right)
  const top = PITCH.goalTop;
  const bot = PITCH.goalBottom;
  const depth = PITCH.goalDepth * dir;
  const back = xLine + depth;

  // net fill
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(Math.min(xLine, back), top, Math.abs(depth), bot - top);

  // net mesh
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  const step = 10;
  for (let gx = Math.min(xLine, back); gx <= Math.max(xLine, back); gx += step) {
    ctx.beginPath(); ctx.moveTo(gx, top); ctx.lineTo(gx, bot); ctx.stroke();
  }
  for (let gy = top; gy <= bot; gy += step) {
    ctx.beginPath(); ctx.moveTo(Math.min(xLine, back), gy); ctx.lineTo(Math.max(xLine, back), gy); ctx.stroke();
  }

  // posts and crossbar/back frame
  ctx.strokeStyle = COLORS.goalFrame;
  ctx.lineWidth = 4;
  ctx.strokeRect(Math.min(xLine, back), top, Math.abs(depth), bot - top);

  // inner goal mouth highlight
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(xLine, top);
  ctx.lineTo(xLine, bot);
  ctx.stroke();
}

function crowdHash(i, j) {
  const n = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

// Rows of tiny supporters around the pitch. On a goal they stand up, throw their
// arms in the air and flash brighter shirts, so the crowd visibly reacts.
function drawCrowd(ctx, state) {
  const celebrate = !!state && (state.match.phase === 'goal' || state.fx.shakeTime > 0);
  const t = state ? state.time : 0;
  const palette = CROWD.shirts;
  const arm = celebrate ? 3.4 : 0;

  // Top stand band (above the ad boards, behind the scoreboard).
  ctx.fillStyle = CROWD.standStep;
  ctx.fillRect(0, 0, W, 40);
  let i = 0;
  for (let y = 9; y <= 33; y += 12) {
    for (let x = 8; x < W; x += 13, i++) {
      const h = crowdHash(i, y);
      const bob = celebrate ? Math.sin(t * 11 + i) * 1.4 : 0;
      const col = palette[Math.floor(h * palette.length)];
      ctx.fillStyle = celebrate ? col : shiftAlpha(col);
      ctx.beginPath();
      ctx.arc(x + (h - 0.5) * 4, y + bob, celebrate ? 2.6 : 2.1, 0, Math.PI * 2);
      ctx.fill();
      if (celebrate) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x - 2, y + bob - 1);
        ctx.lineTo(x - 3.2, y + bob - 1 - arm);
        ctx.moveTo(x + 2, y + bob - 1);
        ctx.lineTo(x + 3.2, y + bob - 1 - arm);
        ctx.stroke();
      }
    }
  }

  // Side stands.
  ctx.fillStyle = CROWD.standStep;
  ctx.fillRect(0, 70, 62, PITCH.bottom - PITCH.top);
  ctx.fillRect(1218, 70, W - 1218, PITCH.bottom - PITCH.top);
  for (let y = 82; y < PITCH.bottom - 10; y += 15) {
    for (let r = 0; r < 3; r++) {
      const hL = crowdHash(r + 7, Math.floor(y));
      const hR = crowdHash(r + 97, Math.floor(y));
      const bobL = celebrate ? Math.sin(t * 10 + y) * 1.2 : 0;
      const bobR = celebrate ? Math.sin(t * 10 + y + 2) * 1.2 : 0;
      ctx.fillStyle = shiftAlpha(palette[Math.floor(hL * palette.length)]);
      ctx.beginPath();
      ctx.arc(12 + r * 17, y + bobL, celebrate ? 2.5 : 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shiftAlpha(palette[Math.floor(hR * palette.length)]);
      ctx.beginPath();
      ctx.arc(1238 + r * 15, y + bobR, celebrate ? 2.5 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // A few supporter flags for colour.
  const flagX = [150, 470, 810, 1130];
  for (let k = 0; k < flagX.length; k++) {
    const fx = flagX[k];
    const sway = celebrate ? Math.sin(t * 7 + k) * 2 : 0;
    ctx.strokeStyle = '#d8d8c8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(fx, 34);
    ctx.lineTo(fx, 16);
    ctx.stroke();
    ctx.fillStyle = palette[(k * 2) % palette.length];
    ctx.beginPath();
    ctx.moveTo(fx, 16);
    ctx.lineTo(fx + 12, 19 + sway);
    ctx.lineTo(fx, 23);
    ctx.closePath();
    ctx.fill();
  }
}

function shiftAlpha(hex) {
  // Slightly darken the far rows so the crowd reads as a background.
  return hex + 'cc';
}

function drawAdBoards(ctx) {
  const boardH = 22;
  const colors = ['#f7e26b', '#ffffff', '#ffcc66', '#d7f0ff'];
  // Top boards
  drawBoardStrip(ctx, PITCH.left, PITCH.top - boardH - 6, PITCH.right - PITCH.left, boardH, colors);
  // Bottom boards
  drawBoardStrip(ctx, PITCH.left, PITCH.bottom + 6, PITCH.right - PITCH.left, boardH, colors);
}

function drawBoardStrip(ctx, x, y, w, h, colors) {
  ctx.fillStyle = '#1a3d1a';
  ctx.fillRect(x - 10, y - 2, w + 20, h + 4);
  const count = 8;
  const segW = w / count;
  ctx.save();
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < count; i++) {
    const bx = x + i * segW;
    ctx.fillStyle = i % 2 === 0 ? '#f4f1d6' : '#e8f4ff';
    ctx.fillRect(bx + 2, y, segW - 4, h);
    ctx.fillStyle = '#234';
    const label = AD_BOARDS[i % AD_BOARDS.length];
    ctx.fillText(label, bx + segW / 2, y + h / 2 + 1);
  }
  ctx.restore();
}
