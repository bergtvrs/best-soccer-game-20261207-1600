// The ball: a free ball rolls and bounces, a kicked ball flies, a carried ball
// rides at its owner's feet. This file owns the physics and the goal-line and
// touchline verdicts; the match engine decides what follows from them.
import { BALL, CROSSBAR_Z, GRAVITY, PITCH, PITCH_CY } from './config.js';
import { GOAL_LEFT_X, GOAL_RIGHT_X, inGoalMouth } from './pitch.js';

export function createBall() {
  return {
    x: PITCH.x + PITCH.width / 2,
    y: PITCH_CY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null, // the player carrying it, or null when it is free
    lastTouch: null, // team key of the last player to touch it
    graceTeam: null, // team allowed to collect it during the grace window
    grace: 0,
    kicker: null, // the player who kicked it: cannot take it back during grace
    spin: 0,
  };
}

export function resetBall(ball) {
  ball.x = PITCH.x + PITCH.width / 2;
  ball.y = PITCH_CY;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.owner = null;
  ball.lastTouch = null;
  ball.graceTeam = null;
  ball.grace = 0;
  ball.kicker = null;
}

/**
 * Kick the ball from its spot toward (tx, ty) at `speed`, with an optional
 * upward `vz` for a chip. The ball is free until someone collects it.
 */
export function kickBall(ball, tx, ty, speed, vz) {
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = vz || 0;
  ball.owner = null;
  ball.grace = BALL.graceSeconds;
}

/** A carried ball rides a step ahead of its owner's feet. */
export function carryBall(ball, owner) {
  ball.owner = owner;
  ball.lastTouch = owner.team;
  ball.x = owner.x + owner.faceX * 15;
  ball.y = owner.y + owner.faceY * 15;
  ball.z = 0;
  ball.vx = owner.vx;
  ball.vy = owner.vy;
  ball.vz = 0;
}

/** Roll, fly and bounce one step. A free ball slows on the grass. */
export function updateBall(ball, dt) {
  if (ball.owner) {
    carryBall(ball, ball.owner);
    return;
  }
  if (ball.grace > 0) ball.grace -= dt;
  else {
    ball.graceTeam = null;
    ball.kicker = null;
  }
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 0) {
    const next = Math.max(0, speed - BALL.friction * dt);
    ball.vx *= next / speed;
    ball.vy *= next / speed;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= GRAVITY * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 70 ? -ball.vz * 0.35 : 0;
    }
  }
  ball.spin += speed * dt * 0.02;
}

/**
 * The nearest player who may take a loose ball claims it. During the grace
 * window after a kick only the kicking team may collect it, so a pass is not
 * stolen the instant it leaves the boot.
 */
export function tryCollect(ball, players, random) {
  if (ball.owner || ball.z > 18) return null;
  let best = null;
  let bestDist = BALL.collectRadius;
  for (const player of players) {
    if (ball.grace > 0 && ball.graceTeam && player.team !== ball.graceTeam) continue;
    if (ball.grace > 0 && player === ball.kicker) continue;
    const d = Math.hypot(player.x - ball.x, player.y - ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  if (!best) return null;
  // A defender lunging in sometimes fumbles the take; the carrier keeps it.
  if (best.team !== ball.lastTouch && random() < 0.12) return null;
  carryBall(ball, best);
  return best;
}

/**
 * Where the ball went out, if anywhere: a goal, a throw-in, a corner or a goal
 * kick. `lastTouch` decides who the restart belongs to.
 */
export function checkOut(ball) {
  if (ball.owner) return null;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.height;
  if (ball.x < GOAL_LEFT_X) {
    if (inGoalMouth(ball.y) && ball.z < CROSSBAR_Z) return { kind: 'goal', team: 'away' };
    return { kind: ball.lastTouch === 'away' ? 'goalkick' : 'corner', team: ball.lastTouch === 'away' ? 'home' : 'away' };
  }
  if (ball.x > GOAL_RIGHT_X) {
    if (inGoalMouth(ball.y) && ball.z < CROSSBAR_Z) return { kind: 'goal', team: 'home' };
    return { kind: ball.lastTouch === 'home' ? 'goalkick' : 'corner', team: ball.lastTouch === 'home' ? 'away' : 'home' };
  }
  if (ball.y < top || ball.y > bottom) {
    return { kind: 'throw', team: ball.lastTouch === 'home' ? 'away' : 'home', top: ball.y < top };
  }
  return null;
}

/** True when the ball is flying toward the goal `teamKey` attacks. */
export function flyingAtGoal(ball, teamKey) {
  const gx = teamKey === 'home' ? GOAL_RIGHT_X : GOAL_LEFT_X;
  const toward = teamKey === 'home' ? ball.vx > 200 : ball.vx < -200;
  return toward && Math.abs(ball.x - gx) < 340 && Math.abs(ball.y - PITCH_CY) < 160;
}
