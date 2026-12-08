// Visual juice: confetti bursts, goal flash, and camera shake.

export function createParticles() {
  return {
    pieces: [],
    shakeTime: 0,
    shakeMag: 0,
    flash: 0,
  };
}

export function triggerGoalFx(fx, x, y) {
  fx.shakeTime = 0.55;
  fx.shakeMag = 10;
  fx.flash = 0.35;
  // confetti burst
  const colors = ['#ff5a4a', '#ffd54a', '#4fc3ff', '#ffffff', '#7CFC6A', '#ff9ad5'];
  for (let i = 0; i < 140; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 320;
    fx.pieces.push({
      x: x + (Math.random() - 0.5) * 40,
      y: y + (Math.random() - 0.5) * 20,
      vx: Math.cos(angle) * speed * 0.7,
      vy: Math.sin(angle) * speed * 0.6 - 120,
      life: 1.5 + Math.random() * 1.2,
      maxLife: 2.7,
      size: 4 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 8,
    });
  }
}

export function triggerKickFx(fx, strength = 1) {
  fx.shakeTime = Math.max(fx.shakeTime, 0.08);
  fx.shakeMag = Math.max(fx.shakeMag, 2.5 * strength);
}

export function updateParticles(fx, dt) {
  if (fx.shakeTime > 0) fx.shakeTime = Math.max(0, fx.shakeTime - dt);
  if (fx.flash > 0) fx.flash = Math.max(0, fx.flash - dt);
  for (let i = fx.pieces.length - 1; i >= 0; i--) {
    const p = fx.pieces[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 220 * dt;
    p.vx *= 0.99;
    p.rot += p.vr * dt;
    if (p.life <= 0 || p.y > 800) fx.pieces.splice(i, 1);
  }
}

export function shakeOffset(fx) {
  if (fx.shakeTime <= 0) return { x: 0, y: 0 };
  const m = fx.shakeMag * (fx.shakeTime / 0.55);
  return {
    x: (Math.random() - 0.5) * m,
    y: (Math.random() - 0.5) * m,
  };
}

export function drawParticles(ctx, fx) {
  for (const p of fx.pieces) {
    const alpha = Math.max(0, Math.min(1, p.life / 0.5));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
    ctx.restore();
  }
  if (fx.flash > 0) {
    ctx.save();
    ctx.globalAlpha = fx.flash * 0.8;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.restore();
  }
}
