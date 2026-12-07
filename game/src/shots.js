// The screenshot scenes behind ?shot=kickoff|buildup|shot|fulltime. Each one plays
// the real rules forward from a fresh match for a fixed time, steered by the same
// autopilot that drives both sides in a simulated match, so the frame is what a
// real game looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const BUILDUP_SECONDS = 42;
const SHOT_SEARCH_SECONDS = 150;
const CHIP_FLIGHT_SECONDS = 0.45;

/** The controlled player at capture: the nearest home outfielder to the ball. */
function syncControlled(match) {
  const home = match.players.filter((p) => p.team === 'home' && p.role !== 'GK');
  let best = match.controlled;
  let bestDist = Infinity;
  for (const player of home) {
    const d = Math.hypot(player.x - match.ball.x, player.y - match.ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  match.controlled = best;
}

/** Step until the match is back in open play (a celebration or restart ends). */
function settleToPlay(engine, match, budgetSeconds) {
  for (let index = 0; index < budgetSeconds / STEP; index += 1) {
    if (match.phase === 'play') return;
    engine.stepMatch(match, STEP, null);
  }
}

/**
 * Set `match` to the named scene and return the screen to draw over it.
 * `engine` is the match engine from main.js ({ createMatch, stepMatch,
 * forceChipShot }); `random` seeds the whole scene.
 */
export function stageShot(name, engine, random) {
  const match = engine.createMatch(random);
  if (name === 'buildup') {
    for (let index = 0; index < BUILDUP_SECONDS / STEP; index += 1) {
      engine.stepMatch(match, STEP, null);
    }
    settleToPlay(engine, match, 10);
    // Keep playing until the ball is in the middle third, so the frame reads
    // as a midfield build-up rather than a goalmouth scramble.
    for (let index = 0; index < 30 / STEP; index += 1) {
      if (match.phase === 'play' && match.ball.x > 430 && match.ball.x < 850) break;
      engine.stepMatch(match, STEP, null);
    }
    settleToPlay(engine, match, 10);
    syncControlled(match);
    return { match, screen: SCREEN_PLAY };
  }
  if (name === 'shot') {
    for (let index = 0; index < SHOT_SEARCH_SECONDS / STEP; index += 1) {
      engine.stepMatch(match, STEP, null);
      // A chip has just left the boot: freeze a third of a second into its
      // flight, while it is still in the air and the keeper is diving.
      if (match.lastShot && match.lastShot.type === 'chip' && !match.ball.owner) {
        let airborne = true;
        for (let step = 0; step < CHIP_FLIGHT_SECONDS / STEP; step += 1) {
          engine.stepMatch(match, STEP, null);
          if (match.ball.owner || match.ball.z < 4) airborne = false;
        }
        if (airborne && match.phase === 'play') {
          if (match.lastShot && match.lastShot.by) match.controlled = match.lastShot.by;
          return { match, screen: SCREEN_PLAY };
        }
      }
      if (match.phase === 'fulltime') break;
    }
    // No chip came off in the search window: stage one with the real shoot
    // path, from a carrier put in range, and freeze it the same way.
    engine.forceChipShot(match);
    for (let step = 0; step < CHIP_FLIGHT_SECONDS / STEP; step += 1) {
      engine.stepMatch(match, STEP, null);
    }
    if (match.lastShot && match.lastShot.by) match.controlled = match.lastShot.by;
    return { match, screen: SCREEN_PLAY };
  }
  if (name === 'fulltime') {
    let steps = 0;
    while (match.phase !== 'fulltime' && steps < 300000) {
      engine.stepMatch(match, STEP, null);
      steps += 1;
    }
    return { match, screen: SCREEN_OVER };
  }
  // kickoff (and any unknown name): the opening whistle, 0-0, 03:00.
  return { match, screen: SCREEN_PLAY };
}
