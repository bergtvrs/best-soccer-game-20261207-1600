// Pitch geometry only: the lines, the goal mouths, the formation anchors and the
// set-play spots. No drawing and no state here, so the match engine and the
// renderer agree on exactly the same pitch.
import { GOAL_HALF, PITCH, PITCH_CY } from './config.js';

export const GOAL_LEFT_X = PITCH.x;
export const GOAL_RIGHT_X = PITCH.x + PITCH.width;

/** True when (x, y) is inside the pitch rectangle. */
export function inPitch(x, y) {
  return x >= PITCH.x && x <= GOAL_RIGHT_X && y >= PITCH.y && y <= PITCH.y + PITCH.height;
}

export function clampToPitch(x, y) {
  return {
    x: Math.min(GOAL_RIGHT_X - 4, Math.max(PITCH.x + 4, x)),
    y: Math.min(PITCH.y + PITCH.height - 4, Math.max(PITCH.y + 4, y)),
  };
}

/** True when the ball is inside the goal mouth's height at the goal line. */
export function inGoalMouth(y) {
  return Math.abs(y - PITCH_CY) <= GOAL_HALF;
}

/**
 * The kickoff formation anchor for a role on a team: home defends the left goal
 * and attacks right, away mirrors it. `ballX`/`ballY` shift the whole shape a
 * quarter of the way toward the ball, so the team tilts with play.
 */
export function formationAnchor(teamKey, role, ballX, ballY) {
  const left = teamKey === 'home';
  const base = {
    GK: { x: 34, y: 0 },
    DF: { x: 250, y: 0 },
    MF: { x: 540, y: 0 },
    FW: { x: 800, y: 0 },
  }[role];
  const x = left ? PITCH.x + base.x : GOAL_RIGHT_X - base.x;
  const y = PITCH_CY;
  const shift = 0.25;
  return {
    x: x + (ballX - (PITCH.x + PITCH.width / 2)) * shift * 0.5,
    y: y + (ballY - PITCH_CY) * shift,
  };
}

/** Lane offsets per role and per player index, so the two defenders split wide. */
export function formationSpot(teamKey, role, index, ballX, ballY) {
  const anchor = formationAnchor(teamKey, role, ballX, ballY);
  const laneY = role === 'DF' ? (index === 1 ? -140 : 140) : 0;
  return { x: anchor.x, y: anchor.y + laneY };
}

/** Distance from a point to the goal the given team attacks. */
export function distToGoal(teamKey, x, y) {
  const gx = teamKey === 'home' ? GOAL_RIGHT_X : GOAL_LEFT_X;
  return Math.hypot(gx - x, PITCH_CY - y);
}

/** Where a set play restarts: throw-in on the touchline, corner on the arc. */
export function throwInSpot(x, top) {
  return {
    x: Math.min(GOAL_RIGHT_X - 30, Math.max(PITCH.x + 30, x)),
    y: top ? PITCH.y + 14 : PITCH.y + PITCH.height - 14,
  };
}

export function cornerSpot(teamKey, top) {
  const attacksRight = teamKey === 'home';
  return {
    x: attacksRight ? GOAL_RIGHT_X - 18 : PITCH.x + 18,
    y: top ? PITCH.y + 18 : PITCH.y + PITCH.height - 18,
  };
}

export function goalKickSpot(teamKey) {
  const defendsLeft = teamKey === 'home';
  return {
    x: defendsLeft ? PITCH.x + 120 : GOAL_RIGHT_X - 120,
    y: PITCH_CY,
  };
}
