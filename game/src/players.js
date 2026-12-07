// The ten players: their teams, roles, names, stamina and movement. No drawing
// and no decisions here — the match engine and the AI tell a player where to go,
// this file moves them there and wears their legs out for sprinting.
import { PITCH, PITCH_CY, PLAYER, ROLES, TEAMS } from './config.js';
import { formationSpot } from './pitch.js';

export function createPlayers() {
  const players = [];
  for (const teamKey of ['home', 'away']) {
    const team = TEAMS[teamKey];
    for (let index = 0; index < 5; index += 1) {
      players.push({
        team: teamKey,
        role: ROLES[index],
        name: team.names[index],
        number: index + 1,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        faceX: team.attack,
        faceY: 0,
        stamina: PLAYER.staminaMax,
        sprinting: false,
        index,
      });
    }
  }
  return players;
}

/** Kickoff shape: both teams on their own half, the kicking forward on the spot. */
export function resetKickoff(players, kickingTeam) {
  const cx = PITCH.x + PITCH.width / 2;
  for (const player of players) {
    const spot = formationSpot(player.team, player.role, player.index, cx, PITCH_CY);
    player.x = spot.x;
    player.y = spot.y;
    player.vx = 0;
    player.vy = 0;
    player.stamina = PLAYER.staminaMax;
    player.sprinting = false;
    if (player.role === 'FW' && player.team === kickingTeam) {
      player.x = cx - (player.team === 'home' ? 26 : -26);
      player.y = PITCH_CY;
    }
    if (player.role === 'MF' && player.team === kickingTeam) {
      player.x = cx - (player.team === 'home' ? 60 : -60);
      player.y = PITCH_CY + 40;
    }
  }
}

export function teamOf(players, teamKey) {
  return players.filter((p) => p.team === teamKey);
}

export function keeperOf(players, teamKey) {
  return players.find((p) => p.team === teamKey && p.role === 'GK');
}

/** The nearest player of a team to a point (outfield only when `outfield` is set). */
export function nearestPlayer(players, teamKey, x, y, outfield) {
  let best = null;
  let bestDist = Infinity;
  for (const player of players) {
    if (player.team !== teamKey) continue;
    if (outfield && player.role === 'GK') continue;
    const d = Math.hypot(player.x - x, player.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  return best;
}

/**
 * Move a player toward a desired velocity. Sprinting drains stamina and, when
 * the tank is empty, the player runs slower than a jog until it recovers.
 */
export function movePlayer(player, wantX, wantY, dt, sprint) {
  const tired = player.stamina < PLAYER.tiredBelow;
  const base = player.role === 'GK' ? PLAYER.keeperSpeed : PLAYER.speed;
  let speed = base;
  player.sprinting = false;
  if (sprint && !tired && (wantX !== 0 || wantY !== 0)) {
    speed = base * PLAYER.sprintMult;
    player.sprinting = true;
    player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
  } else {
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }
  if (tired) speed = base * PLAYER.tiredMult;
  const len = Math.hypot(wantX, wantY);
  const nx = len > 0 ? wantX / len : 0;
  const ny = len > 0 ? wantY / len : 0;
  const targetVx = nx * speed;
  const targetVy = ny * speed;
  const k = Math.min(1, (PLAYER.accel * dt) / Math.max(1, Math.hypot(targetVx - player.vx, targetVy - player.vy)));
  player.vx += (targetVx - player.vx) * k;
  player.vy += (targetVy - player.vy) * k;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  // Outfielders stay on the pitch; the keeper stays near his own goal.
  if (player.role === 'GK') {
    const gx = player.team === 'home' ? PITCH.x + 26 : PITCH.x + PITCH.width - 26;
    player.x = Math.min(gx + 90, Math.max(gx - 90, player.x));
    player.y = Math.min(PITCH_CY + 150, Math.max(PITCH_CY - 150, player.y));
  } else {
    player.x = Math.min(PITCH.x + PITCH.width - 6, Math.max(PITCH.x + 6, player.x));
    player.y = Math.min(PITCH.y + PITCH.height - 6, Math.max(PITCH.y + 6, player.y));
  }
  if (len > 0) {
    player.faceX = nx;
    player.faceY = ny;
  }
}

/** Steer a player toward a point, at full pace; returns the velocity to want. */
export function seek(player, tx, ty) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return { x: 0, y: 0 };
  return { x: dx / d, y: dy / d };
}
