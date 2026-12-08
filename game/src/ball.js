// Ball physics: movement, friction, wall bounces, goal detection, and dribbling attachment.

import { PITCH, BALL } from './config.js';
import { clamp, len, norm } from './math.js';

export function resetBall(ball) {
  ball.x = PITCH.midX;
  ball.y = PITCH.midY;
  ball.vx = 0;
  ball.vy = 0;
  ball.loft = 0;
  ball.loftV = 0;
  ball.curve = 0;
  ball.owner = null;
  ball.trail.length = 0;
}

export function kickBall(ball, angle, speed, loft = 0, curve = 0) {
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.owner = null;
  ball.loft = loft;
  // Lift scales with loft so a driven shot skims and a charged strike rises.
  ball.loftV = loft > 0 ? 5.5 + loft * 3.6 : 0;
  ball.curve = curve;
}

export function attachBallToPlayer(ball, player) {
  // Place ball slightly in front of player in facing direction
  const offset = player.r + ball.r - 2;
  ball.x = player.x + Math.cos(player.facing) * offset;
  ball.y = player.y + Math.sin(player.facing) * offset;
  ball.vx = 0;
  ball.vy = 0;
  ball.loft = 0;
  ball.loftV = 0;
  ball.curve = 0;
  ball.owner = player.id;
  ball.lastTouchTeam = player.team;
  ball.lastTouchPlayer = player.id;
}

export function updateBall(ball, dt, audio) {
  // Trail for motion feel
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 10) ball.trail.shift();

  if (ball.owner) {
    // Dribbled ball is positioned by player logic; keep velocity zero
    ball.vx = 0;
    ball.vy = 0;
    ball.curve = 0;
    return { goal: null, bounced: false, post: false };
  }

  // Integrate
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Loft (visual arc) - doesn't affect goal collision except the ball must be below the bar
  if (ball.loft > 0 || ball.loftV !== 0) {
    ball.loft += ball.loftV * dt;
    ball.loftV -= 34 * dt; // gravity pulls a rising shot back down
    if (ball.loft <= 0) {
      // Landing: a dipping ball keeps more pace than a skied one.
      const impact = clamp(-ball.loftV, 0, 40);
      const damp = 0.9 - Math.min(0.22, impact * 0.004);
      ball.loft = 0;
      ball.loftV = 0;
      ball.curve *= 0.35;
      ball.vx *= damp;
      ball.vy *= damp;
      if (Math.abs(ball.vx) + Math.abs(ball.vy) > 40 && audio) audio.bounce();
    }
  }

  // Swerve: spin bends an airborne ball sideways while it travels.
  if (ball.curve && ball.loft > 0.6) {
    const sp = len(ball.vx, ball.vy);
    if (sp > 10) {
      const nx = -ball.vy / sp;
      const ny = ball.vx / sp;
      const turn = 1 + clamp(ball.loft / 18, 0, 0.8); // more bend when it's up
      ball.vx += nx * ball.curve * turn * dt;
      ball.vy += ny * ball.curve * turn * dt;
    }
    ball.curve *= Math.pow(0.982, dt * 60);
  } else {
    ball.curve *= Math.pow(0.9, dt * 60);
  }

  // Friction
  const speed = len(ball.vx, ball.vy);
  const fric = ball.loft > 0.5 ? BALL.loftDecay : BALL.friction;
  if (speed > 0) {
    const newSpeed = speed * Math.pow(fric, dt * 60);
    const scale = newSpeed < 5 ? 0 : newSpeed / speed;
    ball.vx *= scale;
    ball.vy *= scale;
  }

  let bounced = false;
  let post = false;
  let goal = null;

  // Goal logic:
  // Home defends the LEFT goal (its GK starts left) and attacks the RIGHT one.
  // Away defends the RIGHT goal and attacks the LEFT one.
  // A goal only counts when the whole ball is past the line and inside the frame.
  const inLeftMouth = ball.y > PITCH.goalTop + ball.r * 0.5 && ball.y < PITCH.goalBottom - ball.r * 0.5;
  const inRightMouth = inLeftMouth;

  // Left goal mouth / line
  if (ball.x - ball.r < PITCH.left) {
    if (inLeftMouth && ball.loft < 28) {
      if (ball.x + ball.r <= PITCH.left) goal = 'away';
      // The net catches the ball a little behind the line.
      if (ball.x - ball.r < PITCH.left - PITCH.goalDepth + 4) {
        ball.x = PITCH.left - PITCH.goalDepth + ball.r + 4;
        ball.vx = Math.abs(ball.vx) * 0.18;
        ball.vy *= 0.55;
        ball.curve *= 0.2;
        bounced = true;
      }
    } else if (ball.y <= PITCH.goalTop + ball.r && ball.y >= PITCH.goalTop - 14 && Math.abs(ball.x - PITCH.left) < 14) {
      post = true;
      ball.y = PITCH.goalTop - ball.r;
      ball.vy = -Math.abs(ball.vy) * 0.62 - 35;
      ball.vx = Math.abs(ball.vx) * 0.55 + 55;
      ball.loftV = Math.max(ball.loftV, 6);
      ball.curve *= 0.3;
      bounced = true;
    } else if (ball.y >= PITCH.goalBottom - ball.r && ball.y <= PITCH.goalBottom + 14 && Math.abs(ball.x - PITCH.left) < 14) {
      post = true;
      ball.y = PITCH.goalBottom + ball.r;
      ball.vy = Math.abs(ball.vy) * 0.62 + 35;
      ball.vx = Math.abs(ball.vx) * 0.55 + 55;
      ball.loftV = Math.max(ball.loftV, 6);
      ball.curve *= 0.3;
      bounced = true;
    } else {
      ball.x = PITCH.left + ball.r;
      ball.vx = Math.abs(ball.vx) * BALL.bounce;
      ball.vy *= 0.92;
      bounced = true;
    }
  }

  // Right goal mouth / line
  if (goal === null && ball.x + ball.r > PITCH.right) {
    if (inRightMouth && ball.loft < 28) {
      if (ball.x - ball.r >= PITCH.right) goal = 'home';
      if (ball.x + ball.r > PITCH.right + PITCH.goalDepth - 4) {
        ball.x = PITCH.right + PITCH.goalDepth - ball.r - 4;
        ball.vx = -Math.abs(ball.vx) * 0.18;
        ball.vy *= 0.55;
        ball.curve *= 0.2;
        bounced = true;
      }
    } else if (ball.y <= PITCH.goalTop + ball.r && ball.y >= PITCH.goalTop - 14 && Math.abs(ball.x - PITCH.right) < 14) {
      post = true;
      ball.y = PITCH.goalTop - ball.r;
      ball.vy = -Math.abs(ball.vy) * 0.62 - 35;
      ball.vx = -Math.abs(ball.vx) * 0.55 - 55;
      ball.loftV = Math.max(ball.loftV, 6);
      ball.curve *= 0.3;
      bounced = true;
    } else if (ball.y >= PITCH.goalBottom - ball.r && ball.y <= PITCH.goalBottom + 14 && Math.abs(ball.x - PITCH.right) < 14) {
      post = true;
      ball.y = PITCH.goalBottom + ball.r;
      ball.vy = Math.abs(ball.vy) * 0.62 + 35;
      ball.vx = -Math.abs(ball.vx) * 0.55 - 55;
      ball.loftV = Math.max(ball.loftV, 6);
      ball.curve *= 0.3;
      bounced = true;
    } else {
      ball.x = PITCH.right - ball.r;
      ball.vx = -Math.abs(ball.vx) * BALL.bounce;
      ball.vy *= 0.92;
      bounced = true;
    }
  }

  // Top/bottom walls (touchlines) - bounce unless inside goal mouth area already handled
  if (ball.y - ball.r < PITCH.top) {
    ball.y = PITCH.top + ball.r;
    ball.vy = Math.abs(ball.vy) * BALL.bounce;
    bounced = true;
  }
  if (ball.y + ball.r > PITCH.bottom) {
    ball.y = PITCH.bottom - ball.r;
    ball.vy = -Math.abs(ball.vy) * BALL.bounce;
    bounced = true;
  }

  // Clamp speed
  const sp = len(ball.vx, ball.vy);
  if (sp > BALL.maxSpeed) {
    const n = norm(ball.vx, ball.vy);
    ball.vx = n.x * BALL.maxSpeed;
    ball.vy = n.y * BALL.maxSpeed;
  }

  if (bounced && audio) {
    if (post) audio.post(); else audio.bounce();
  }

  return { goal, bounced, post };
}

export function ballLoose(ball) {
  ball.owner = null;
}
