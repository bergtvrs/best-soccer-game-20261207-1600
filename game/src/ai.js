// The brains: what the ball carrier does with it, where everyone else runs, and
// how the keeper reads a shot. The same decisions drive the CPU side in a live
// game and both sides in the autopilot, so a simulated match plays like a real one.
import { GOAL_HALF, KEEPER, PITCH, PITCH_CY, SHOT, TEAMS } from './config.js';
import { GOAL_LEFT_X, GOAL_RIGHT_X, distToGoal, formationSpot } from './pitch.js';
import { keeperOf, nearestPlayer, teamOf } from './players.js';

function goalX(teamKey) {
  return teamKey === 'home' ? GOAL_RIGHT_X : GOAL_LEFT_X;
}

function goalYTarget(carrier, type) {
  const near = carrier.y < PITCH_CY ? -1 : 1;
  if (type === 'driven') return PITCH_CY + near * (GOAL_HALF - 10);
  if (type === 'chip') return PITCH_CY - near * (GOAL_HALF - 14);
  return PITCH_CY - near * (GOAL_HALF - 8); // placed: the far bottom corner
}

export function bestPassTarget(match, carrier, through) {
  const mates = teamOf(match.players, carrier.team).filter((p) => p !== carrier);
  const attack = TEAMS[carrier.team].attack;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of mates) {
    const dx = mate.x - carrier.x;
    const dy = mate.y - carrier.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30 || dist > 520) continue;
    const forward = (dx * attack) / dist; // 1 = straight up the pitch
    const aim = carrier.faceX * attack;
    const aligned = (dx * carrier.faceX + dy * carrier.faceY) / dist;
    const nearestFoe = Math.min(
      ...teamOf(match.players, carrier.team === 'home' ? 'away' : 'home').map((f) => Math.hypot(f.x - mate.x, f.y - mate.y)),
    );
    let score = forward * 2 + aligned * 1.5 + Math.min(120, nearestFoe) / 120;
    if (through) score += forward * 2 - dist / 400;
    if (mate.role === 'GK') score -= 3;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/**
 * What the carrier does this step: dribble at goal, pass when pressed, shoot
 * when in range. Returns { mx, my, sprint, pass, through, shoot }.
 */
export function carrierDecision(match, carrier, random) {
  const gx = goalX(carrier.team);
  const dist = distToGoal(carrier.team, carrier.x, carrier.y);
  const foes = teamOf(match.players, carrier.team === 'home' ? 'away' : 'home');
  const nearestFoe = Math.min(...foes.map((f) => Math.hypot(f.x - carrier.x, f.y - carrier.y)));
  const decision = { mx: 0, my: 0, sprint: false, pass: false, through: false, shoot: null };

  // In range and with a lane: shoot, most often when the keeper is beaten.
  if (dist < 320 && Math.abs(carrier.y - PITCH_CY) < 240) {
    const chance = dist < 190 ? 2.2 : 1.2;
    if (random() < chance * (1 / 60) * 3.7) {
      const keeper = keeperOf(match.players, carrier.team === 'home' ? 'away' : 'home');
      const keeperOffLine = Math.abs(keeper.y - PITCH_CY) > 26 || Math.abs(keeper.x - (carrier.team === 'home' ? GOAL_RIGHT_X : GOAL_LEFT_X)) > 60;
      if (dist > 200 && keeperOffLine && random() < 0.45) decision.shoot = 'chip';
      else if (random() < 0.3) decision.shoot = 'placed';
      else decision.shoot = 'driven';
      return decision;
    }
  }
  // Pressed hard, or a runner is free ahead: move the ball on.
  if (nearestFoe < 60 || random() < 0.01) {
    if (random() < 0.3) decision.through = true;
    else decision.pass = true;
    return decision;
  }
  // Otherwise dribble at goal, sprinting when there is grass ahead.
  const dx = gx - carrier.x;
  const dy = PITCH_CY - carrier.y;
  const d = Math.hypot(dx, dy) || 1;
  const wiggle = Math.sin(match.clock * 2 + carrier.index) * 0.35;
  decision.mx = dx / d + -dy / d * wiggle;
  decision.my = dy / d + dx / d * wiggle;
  decision.sprint = nearestFoe > 90 && dist > 120;
  return decision;
}

/**
 * Where an off-ball player runs: the two nearest outfielders press the carrier,
 * the rest hold their shape, and the keeper tracks the ball on his line.
 */
export function offBallTarget(match, player) {
  const ball = match.ball;
  const carrier = ball.owner;
  const keeper = keeperOf(match.players, player.team);
  if (player === keeper) {
    const gx = player.team === 'home' ? GOAL_LEFT_X + 26 : GOAL_RIGHT_X - 26;
    const y = Math.min(PITCH_CY + 120, Math.max(PITCH_CY - 120, PITCH_CY + (ball.y - PITCH_CY) * 0.25));
    return { x: gx, y, sprint: false };
  }
  if (carrier && carrier.team !== player.team) {
    const pressers = teamOf(match.players, player.team)
      .filter((p) => p.role !== 'GK')
      .sort((a, b) => Math.hypot(a.x - carrier.x, a.y - carrier.y) - Math.hypot(b.x - carrier.x, b.y - carrier.y));
    if (pressers[0] === player || pressers[1] === player) {
      // Sprint to close down, then jog the last stretch so the carrier has a
      // beat to pass before the tackle comes in.
      const dist = Math.hypot(player.x - carrier.x, player.y - carrier.y);
      return { x: carrier.x, y: carrier.y, sprint: dist > 70 };
    }
  }
  // A pass is coming to this team: the nearest man runs to meet it.
  if (!carrier && ball.graceTeam === player.team) {
    const chaser = nearestPlayer(match.players, player.team, ball.x, ball.y, false);
    if (chaser === player) {
      return { x: ball.x + ball.vx * 0.3, y: ball.y + ball.vy * 0.3, sprint: true };
    }
  }
  // A loose ball: the nearest outfielder of each team hunts it down.
  if (!carrier) {
    const chaser = nearestPlayer(match.players, player.team, ball.x, ball.y, true);
    if (chaser === player) {
      return { x: ball.x + ball.vx * 0.25, y: ball.y + ball.vy * 0.25, sprint: true };
    }
  }
  // With the ball: push up in support, a step ahead of the carrier.
  if (carrier && carrier.team === player.team) {
    const spot = formationSpot(player.team, player.role, player.index, ball.x, ball.y);
    const attack = TEAMS[player.team].attack;
    return { x: spot.x + attack * 70, y: spot.y, sprint: false };
  }
  return { ...formationSpot(player.team, player.role, player.index, ball.x, ball.y), sprint: false };
}

/**
 * The keeper's dive: when a shot is flying at his goal he sprints for the point
 * where it will cross the line, after a short reaction delay.
 */
export function keeperDiveTarget(match, keeper, shot) {
  const gx = keeper.team === 'home' ? GOAL_LEFT_X : GOAL_RIGHT_X;
  if (!shot || shot.elapsed < KEEPER.reactDelay) return null;
  const ball = match.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 200) return null;
  const t = Math.abs((gx - ball.x) / (ball.vx || 1));
  const crossY = ball.y + ball.vy * t;
  return { x: gx, y: Math.min(PITCH_CY + GOAL_HALF + 20, Math.max(PITCH_CY - GOAL_HALF - 20, crossY)), sprint: true };
}

export function shootTarget(carrier, type) {
  return { x: goalX(carrier.team), y: goalYTarget(carrier, type) };
}

export function shotOnTarget(type, random) {
  return random() < SHOT[type].onTarget;
}

export function nearestFoeTo(match, teamKey, x, y) {
  return nearestPlayer(match.players, teamKey === 'home' ? 'away' : 'home', x, y, false);
}
