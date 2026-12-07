// Boot and the one loop: input is read every frame, the match advances in fixed
// 1/60 s steps, and the renderer paints what is there. The match moves between
// title, play, paused, half-time and full-time; inside play it runs kickoffs,
// throw-ins, corners and goal kicks, three kinds of shot, sprint stamina and a
// pressing AI on both sides.
//
// ?seed=N fixes the random pattern. ?shot=kickoff|buildup|shot|fulltime (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot. ?sim=match plays a whole match with
// the autopilot as fast as it can and reports it on window.__simResult.
import { BALL, HALF_SECONDS, KEEPER, PITCH, PITCH_CY, STEP, TEAMS } from './config.js';
import { createRandom } from './random.js';
import { createBall, carryBall, checkOut, flyingAtGoal, kickBall, resetBall, tryCollect, updateBall } from './ball.js';
import { createPlayers, keeperOf, movePlayer, nearestPlayer, resetKickoff, seek, teamOf } from './players.js';
import { bestPassTarget, carrierDecision, keeperDiveTarget, offBallTarget, shootTarget, shotOnTarget } from './ai.js';
import { GOAL_RIGHT_X, cornerSpot, goalKickSpot, throwInSpot } from './pitch.js';
import { createCrowd, crowdCheer, crowdGoal, crowdUpdate } from './crowd.js';
import {
  ACTION_CONFIRM, ACTION_PAUSE, ACTION_PASS, ACTION_SHOOT_CHIP, ACTION_SHOOT_DRIVEN, ACTION_SHOOT_PLACED,
  ACTION_THROUGH, createInput,
} from './input.js';
import { createRenderer, SCREEN_HALFTIME, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const sim = params.get('sim');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');

/** A fresh match: two teams in kickoff shape, Garuda to kick off, clock 03:00. */
export function createMatch(random) {
  const players = createPlayers();
  const ball = createBall();
  const match = {
    random,
    time: 0,
    players,
    ball,
    score: { home: 0, away: 0 },
    clock: HALF_SECONDS,
    half: 1,
    phase: 'play',
    phaseTimer: 0,
    kickoffTeam: 'home',
    controlled: null,
    crowd: createCrowd(),
    stats: { shots: { home: 0, away: 0 }, passes: { home: 0, away: 0 } },
    goals: [],
    winner: null,
    lastGain: 0,
    netShake: { home: 0, away: 0 },
    lastShot: null,
    setPlayLabel: '',
  };
  resetKickoff(players, 'home');
  resetBall(ball);
  const forward = players.find((p) => p.team === 'home' && p.role === 'FW');
  carryBall(ball, forward);
  match.controlled = forward;
  return match;
}

function kickoff(match, team) {
  match.kickoffTeam = team;
  resetKickoff(match.players, team);
  resetBall(match.ball);
  const forward = match.players.find((p) => p.team === team && p.role === 'FW');
  carryBall(match.ball, forward);
  match.lastGain = match.time;
  match.lastShot = null;
  match.phase = 'play';
  match.phaseTimer = 0;
  match.setPlayLabel = '';
}

function minuteOf(match) {
  const played = (match.half - 1) * HALF_SECONDS + (HALF_SECONDS - match.clock);
  return Math.floor(played / 60) + 1;
}

function doPass(match, carrier, through) {
  const target = bestPassTarget(match, carrier, through);
  if (!target) return false;
  const attack = TEAMS[carrier.team].attack;
  const lead = through ? 0.45 : 0.25;
  const tx = target.x + target.vx * lead + (through ? attack * 60 : 0);
  const ty = target.y + target.vy * lead;
  kickBall(match.ball, tx, ty, through ? BALL.throughSpeed : BALL.passSpeed, 0);
  match.ball.graceTeam = carrier.team;
  match.ball.kicker = carrier;
  match.ball.lastTouch = carrier.team;
  match.stats.passes[carrier.team] += 1;
  return true;
}

function doShoot(match, carrier, type) {
  const target = shootTarget(carrier, type);
  let vz = 0;
  let speed = BALL.drivenSpeed;
  if (type === 'chip') {
    speed = BALL.chipSpeed;
    vz = BALL.chipVz;
  } else if (type === 'placed') {
    speed = BALL.placedSpeed;
  }
  if (!shotOnTarget(type, match.random)) {
    // A miss: wide of the post, or over the bar on a chip.
    if (type === 'chip' && match.random() < 0.5) vz += 130;
    else target.y += (target.y < PITCH_CY ? -1 : 1) * (70 + match.random() * 40);
  }
  kickBall(match.ball, target.x, target.y, speed, vz);
  match.ball.kicker = carrier;
  match.ball.lastTouch = carrier.team;
  match.stats.shots[carrier.team] += 1;
  match.lastShot = { type, team: carrier.team, elapsed: 0, by: carrier };
  crowdCheer(match.crowd, 0.15);
}

function handleGoal(match, scoringTeam) {
  match.score[scoringTeam] += 1;
  match.goals.push({ team: scoringTeam, minute: minuteOf(match), half: match.half });
  const defending = scoringTeam === 'home' ? 'away' : 'home';
  match.netShake[defending] = 1;
  crowdGoal(match.crowd, TEAMS[scoringTeam].name);
  match.phase = 'goal';
  match.phaseTimer = 2.6;
  match.lastShot = null;
}

/** Restart after the ball went out: put it on the spot, hand it to the taker. */
function handleSetPlay(match, out) {
  const team = out.team;
  let spot;
  let label = '';
  if (out.kind === 'throw') {
    spot = throwInSpot(match.ball.x, out.top);
    label = 'THROW-IN';
  } else if (out.kind === 'corner') {
    spot = cornerSpot(team, match.ball.y < PITCH_CY);
    label = 'CORNER';
  } else {
    spot = goalKickSpot(team === 'home' ? 'away' : 'home');
    label = 'GOAL KICK';
  }
  const taker = nearestPlayer(match.players, team, spot.x, spot.y, out.kind !== 'goalkick');
  match.ball.x = spot.x;
  match.ball.y = spot.y;
  match.ball.z = 0;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  carryBall(match.ball, taker);
  match.lastGain = match.time;
  match.crowd.banner = `${label} — ${TEAMS[team].name}`;
  match.crowd.bannerTimer = 1.4;
  match.phase = 'setplay';
  match.phaseTimer = 1.4;
  match.lastShot = null;
}

function endHalf(match) {
  if (match.half === 1) {
    match.phase = 'halftime';
    match.phaseTimer = 3;
  } else {
    match.phase = 'fulltime';
    match.winner = match.score.home === match.score.away ? 'draw' : match.score.home > match.score.away ? 'home' : 'away';
    match.crowd.excitement = 1;
    match.crowd.waving = true;
    match.crowd.wave = 0;
  }
}

/**
 * One fixed step. `human` is null for a fully autopiloted match (both teams AI);
 * otherwise it carries the live player's direction, sprint and action flags and
 * the AI runs the away side plus the home off-ball players.
 */
export function stepMatch(match, dt, human) {
  match.time += dt;
  crowdUpdate(match.crowd, dt);
  match.netShake.home = Math.max(0, match.netShake.home - dt * 0.8);
  match.netShake.away = Math.max(0, match.netShake.away - dt * 0.8);
  if (match.lastShot) match.lastShot.elapsed += dt;

  if (match.phase === 'goal') {
    match.phaseTimer -= dt;
    if (match.phaseTimer <= 0) {
      // The team that conceded kicks off again.
      const lastGoal = match.goals[match.goals.length - 1];
      kickoff(match, lastGoal.team === 'home' ? 'away' : 'home');
    }
    return;
  }
  if (match.phase === 'setplay') {
    match.phaseTimer -= dt;
    if (match.phaseTimer <= 0) match.phase = 'play';
    return;
  }
  if (match.phase === 'halftime') {
    match.phaseTimer -= dt;
    if (match.phaseTimer <= 0) {
      match.half = 2;
      match.clock = HALF_SECONDS;
      kickoff(match, 'away');
    }
    return;
  }
  if (match.phase !== 'play') return;

  match.clock -= dt;
  if (match.clock <= 0) {
    match.clock = 0;
    endHalf(match);
    return;
  }

  const ball = match.ball;
  // Who the human steers: the nearest home outfielder to the ball.
  if (human) {
    match.controlled = nearestPlayer(match.players, 'home', ball.x, ball.y, true) || match.controlled;
  }

  for (const player of match.players) {
    const isCarrier = ball.owner === player;
    const isControlled = human && match.controlled === player;
    if (isCarrier && !isControlled) {
      const decision = carrierDecision(match, player, match.random);
      if (decision.shoot) doShoot(match, player, decision.shoot);
      else if (decision.through) doPass(match, player, true);
      else if (decision.pass) doPass(match, player, false);
      else {
        const want = { x: decision.mx, y: decision.my };
        movePlayer(player, want.x, want.y, dt, decision.sprint);
      }
    } else if (isCarrier && isControlled) {
      const dir = human.dir;
      movePlayer(player, dir.x, dir.y, dt, human.sprint);
      if (human.actions & ACTION_PASS) doPass(match, player, false);
      else if (human.actions & ACTION_THROUGH) doPass(match, player, true);
      else if (human.actions & ACTION_SHOOT_DRIVEN) doShoot(match, player, 'driven');
      else if (human.actions & ACTION_SHOOT_CHIP) doShoot(match, player, 'chip');
      else if (human.actions & ACTION_SHOOT_PLACED) doShoot(match, player, 'placed');
    } else if (player.role === 'GK') {
      // A shot flying at this keeper's goal: dive for the crossing point.
      const dive = keeperDiveTarget(match, player, match.lastShot);
      if (dive && flyingAtGoal(ball, player.team === 'home' ? 'away' : 'home')) {
        const dx = dive.x - player.x;
        const dy = dive.y - player.y;
        const d = Math.hypot(dx, dy) || 1;
        const step = Math.min(d, KEEPER.diveSpeed * dt);
        player.x += (dx / d) * step;
        player.y += (dy / d) * step;
        const gx = player.team === 'home' ? PITCH.x : GOAL_RIGHT_X;
        player.x = Math.min(gx + 90, Math.max(gx - 90, player.x));
        player.y = Math.min(PITCH_CY + 150, Math.max(PITCH_CY - 150, player.y));
      } else {
        const target = offBallTarget(match, player);
        const want = seek(player, target.x, target.y);
        movePlayer(player, want.x, want.y, dt, target.sprint);
      }
    } else {
      const target = offBallTarget(match, player);
      const want = seek(player, target.x, target.y);
      movePlayer(player, want.x, want.y, dt, target.sprint);
    }
  }

  updateBall(ball, dt);

  // The keeper smothers a shot he gets a glove to.
  for (const teamKey of ['home', 'away']) {
    const keeper = keeperOf(match.players, teamKey);
    if (!ball.owner && match.lastShot && Math.hypot(keeper.x - ball.x, keeper.y - ball.y) < 18 && ball.z < 20) {
      if (match.random() < 0.5) {
        carryBall(ball, keeper);
        match.lastShot = null;
      } else {
        // Parried away from goal.
        const away = keeper.team === 'home' ? 1 : -1;
        kickBall(ball, keeper.x + away * 200, keeper.y + (match.random() - 0.5) * 260, 300, 0);
        ball.kicker = keeper;
        match.lastShot = null;
      }
    }
  }

  // A pressing defender steals the ball off the carrier's toes — but not in
  // the first beat after the carrier won it, so a move can develop.
  if (ball.owner && ball.z === 0 && match.time - match.lastGain > 0.4) {
    const carrier = ball.owner;
    const foes = teamOf(match.players, carrier.team === 'home' ? 'away' : 'home');
    for (const foe of foes) {
      if (Math.hypot(foe.x - carrier.x, foe.y - carrier.y) < 13 && match.random() < dt * 0.45) {
        carryBall(ball, foe);
        match.lastGain = match.time;
        break;
      }
    }
  }

  const collected = tryCollect(ball, match.players, match.random);
  if (collected) match.lastGain = match.time;
  void collected;

  const out = checkOut(ball);
  if (out) {
    if (out.kind === 'goal') handleGoal(match, out.team);
    else handleSetPlay(match, out);
  }
}

/** Stage a chip shot with the real shoot path: a home carrier put in range. */
export function forceChipShot(match) {
  const carrier = nearestPlayer(match.players, 'home', PITCH.x + PITCH.width - 260, PITCH_CY, true);
  carrier.x = PITCH.x + PITCH.width - 260;
  carrier.y = PITCH_CY + 30;
  carrier.faceX = 1;
  carrier.faceY = 0;
  carryBall(match.ball, carrier);
  match.phase = 'play';
  doShoot(match, carrier, 'chip');
}

/** The autopilot match engine the screenshot scenes share with the live game. */
const engine = { createMatch, stepMatch, forceChipShot };

// Debug handle: lets a headless playtest step the real engine and inspect it.
window.__engine = engine;

function runShot(name) {
  const { match, screen } = stageShot(name, engine, createRandom(seed));
  const renderer = createRenderer(canvas);
  let painted = 0;
  function paint() {
    renderer.draw(match, screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** Play a whole match with the autopilot as fast as it can and report it. */
function runSim() {
  const match = createMatch(createRandom(seed));
  let steps = 0;
  while (match.phase !== 'fulltime' && steps < 300000) {
    stepMatch(match, STEP, null);
    steps += 1;
  }
  const renderer = createRenderer(canvas);
  renderer.draw(match, SCREEN_OVER);
  window.__simResult = {
    scoreHome: match.score.home,
    scoreAway: match.score.away,
    goals: match.goals,
    shots: match.stats.shots,
    passes: match.stats.passes,
    steps,
    fulltime: match.phase === 'fulltime',
    winner: match.winner,
  };
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas);
  const match = createMatch(createRandom(seed));
  const renderer = createRenderer(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();

  window.__game = { match, get screen() { return screen; } };

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    Object.assign(match, createMatch(createRandom(seed)));
    pendingActions = 0;
    screen = SCREEN_PLAY;
    announce('Garuda Street Cup. Garuda Merah vs Komodo Biru. Babak 1.');
  }

  // One-shot presses are taken once per frame and handed to the first step that
  // runs, so a pass or a shot is never eaten by the pause handler or fired twice.
  let pendingActions = 0;

  function step() {
    if (screen === SCREEN_TITLE) {
      crowdUpdate(match.crowd, STEP);
      match.time += STEP;
      return;
    }
    const actions = pendingActions;
    pendingActions = 0;
    const dir = input.direction();
    const human = { dir, sprint: input.sprinting(), actions };
    stepMatch(match, STEP, human);
    if (match.phase === 'fulltime') {
      screen = SCREEN_OVER;
      announce(`Full-time. Garuda ${match.score.home}, Komodo ${match.score.away}.`);
    } else if (match.phase === 'halftime') {
      screen = SCREEN_HALFTIME;
    } else if (screen === SCREEN_HALFTIME && match.phase === 'play') {
      screen = SCREEN_PLAY;
    }
  }

  function handleActions() {
    if (pendingActions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      pendingActions &= ~ACTION_CONFIRM;
      startMatch();
    } else if (pendingActions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      pendingActions &= ~ACTION_PAUSE;
      screen = SCREEN_PAUSED;
      announce('Jeda.');
    } else if (pendingActions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      pendingActions &= ~(ACTION_PAUSE | ACTION_CONFIRM);
      screen = SCREEN_PLAY;
      announce('Lanjut.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    pendingActions |= input.takeActions();
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_HALFTIME) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_HALFTIME)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(match, screen);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Jeda.');
    }
  });

  announce('Garuda Street Cup. Tekan Space atau klik untuk kick-off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else if (sim === 'match') runSim();
else runGame();
