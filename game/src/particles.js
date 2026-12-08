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
  fx.shakeTime = 0.65;
  fx.shakeMag = 12;
  fx.flash = 0.22; // quick bright pop (camera flash feel)
  // confetti burst from the goal mouth / net area
  const colors = ['#ff5a4a', '#ffd54a', '#4fc3ff', '#ffffff', '#7CFC6A', '#ff9ad5', '#ffb36b'];
  const towardCenter = x < 640 ? 1 : -1;
  for (let i = 0; i < 120; i++) {
    const angle = (Math.random() - 0.5) * Math.PI * 0.9 + (towardCenter > 0 ? 0 : Math.PI);
    const speed = 90 + Math.random() * 340;
    fx.pieces.push({
      x: x + (Math.random() - 0.5) * 30,
      y: y + (Math.random() - 0.5) * 40,
      vx: Math.cos(angle) * speed * 0.8 + towardCenter * 60,
      vy: Math.sin(angle) * speed * 0.45 - 140 - Math.random() * 80,
      life: 1.6 + Math.random() * 1.4,
      maxLife: 3.0,
      size: 4 + Math.random() * 7,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 10,
    });
  }

  // Extra confetti showers from the stands (top and bottom) so the crowd reacts.
  const standSources = [
    { sx: 320, sy: 18, dir: 1 },
    { sx: 640, sy: 16, dir: 1 },
    { sx: 960, sy: 18, dir: 1 },
    { sx: 320, sy: 702, dir: -1 },
    { sx: 640, sy: 704, dir: -1 },
    { sx: 960, sy: 702, dir: -1 },
  ];
  for (const src of standSources) {
    for (let i = 0; i < 18; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const speed = 60 + Math.random() * 180;
      fx.pieces.push({
        x: src.sx + (Math.random() - 0.5) * 120,
        y: src.sy + (Math.random() - 0.5) * 8,
        vx: spread * speed,
        vy: src.dir * (40 + Math.random() * 140),
        life: 1.8 + Math.random() * 1.6,
        maxLife: 3.4,
        size: 3 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 9,
        fromStand: true,
      });
    }
  }
}

export function triggerKickFx(fx, strength = 1) {
  fx.shakeTime = Math.max(fx.shakeTime, 0.08);
  fx.shakeMag = Math.max(fx.shakeMag, 2.5 * strength);
}

export function updateParticles(fx, dt) {
  if (fx.shakeTime > 0) fx.shakeTime = Math.max(0, fx.shakeTime - dt);
  // Flash decays a bit faster so it reads like a camera pop, not a whiteout.
  if (fx.flash > 0) fx.flash = Math.max(0, fx.flash - dt * 1.4);
  for (let i = fx.pieces.length - 1; i >= 0; i--) {
    const p = fx.pieces[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Stand confetti floats down gently; goal-mouth burst falls faster.
    p.vy += (p.fromStand ? 120 : 240) * dt;
    p.vx *= p.fromStand ? 0.985 : 0.99;
    p.rot += p.vr * dt;
    if (p.life <= 0 || p.y > 820 || p.y < -120) fx.pieces.splice(i, 1);
  }
}

export function shakeOffset(fx) {
  if (fx.shakeTime <= 0) return { x: 0, y: 0 };
  // Ease out so the impact pops then settles.
  const t = fx.shakeTime / 0.65;
  const m = fx.shakeMag * t * t;
  return {
    x: (Math.random() - 0.5) * m,
    y: (Math.random() - 0.5) * m * 0.7,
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
    // A couple of simple shapes for a livelier burst.
    if (p.size > 7.5) {
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size * 0.35, p.size);
    } else {
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
    }
    ctx.restore();
  }
  if (fx.flash > 0) {
    ctx.save();
    // Warm camera-pop flash that fades quickly.
    ctx.globalAlpha = Math.min(0.55, fx.flash * 0.9);
    ctx.fillStyle = '#fff7d6';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.restore();
  }
}
