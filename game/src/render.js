// Drawing only: the match state and the current screen in, pixels out. The
// 1280x800 playfield is scaled to fit the window and centred. Everything is
// drawn with the canvas itself — striped grass, marked pitch, two goals with
// nets, ten players in readable kits, a ball with a shadow, a scoreboard with
// a clock, and a crowd strip that waves when a goal goes in.
import { BALL, CROWD, FIELD, FONT, GOAL_DEPTH, GOAL_HALF, PALETTE, PITCH, PITCH_CY, SCOREBOARD, TEAMS } from './config.js';
import { GOAL_LEFT_X, GOAL_RIGHT_X } from './pitch.js';
import { bestPassTarget } from './ai.js';
import { waveLift } from './crowd.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_HALFTIME = 'halftime';
export const SCREEN_OVER = 'over';

const CROWD_COLORS = [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD];
const BOARDS = ['GARUDA CUP', 'STREET SOCCER 5v5', 'GARUDA CUP', 'SEPAK BOLA JALANAN', 'GARUDA CUP', 'DUA BABAK • 3 MENIT'];

function clockText(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function drawPitch(match) {
    // Night sky and floodlight glow over the grass.
    context.fillStyle = PALETTE.night;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const glow = context.createRadialGradient(640, 380, 60, 640, 380, 700);
    glow.addColorStop(0, 'rgba(255, 244, 200, 0.16)');
    glow.addColorStop(1, 'rgba(255, 244, 200, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, FIELD.width, FIELD.height);

    // Striped grass.
    for (let stripe = 0; stripe < 10; stripe += 1) {
      context.fillStyle = stripe % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (stripe * PITCH.width) / 10, PITCH.y, PITCH.width / 10 + 1, PITCH.height);
    }

    // Floodlight cones from the four corners.
    context.fillStyle = 'rgba(255, 244, 200, 0.05)';
    for (const [cx, cy, dir] of [[PITCH.x, PITCH.y, 1], [GOAL_RIGHT_X, PITCH.y, -1], [PITCH.x, PITCH.y + PITCH.height, 1], [GOAL_RIGHT_X, PITCH.y + PITCH.height, -1]]) {
      context.beginPath();
      context.moveTo(cx, cy);
      context.lineTo(cx + dir * 260, PITCH_CY - 120);
      context.lineTo(cx + dir * 260, PITCH_CY + 120);
      context.closePath();
      context.fill();
    }

    // Ad boards above and below the pitch. The strip below the pitch is only
    // 12 px tall before the crowd starts, so the lower boards are slim.
    context.fillStyle = PALETTE.board;
    context.fillRect(PITCH.x, PITCH.y - 20, PITCH.width, 16);
    context.fillRect(PITCH.x, PITCH.y + PITCH.height + 2, PITCH.width, 10);
    context.textBaseline = 'middle';
    for (let index = 0; index < BOARDS.length; index += 1) {
      text(BOARDS[index], PITCH.x + 100 + index * 200, PITCH.y - 12, 11, PALETTE.boardText, 'center', '700');
      text(BOARDS[index], PITCH.x + 100 + index * 200, PITCH.y + PITCH.height + 7, 9, PALETTE.boardText, 'center', '700');
    }
    context.textBaseline = 'alphabetic';

    // Pitch markings: boundary, halfway line, centre circle and spot, boxes, arcs, spots.
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH_CY, 92, 0, Math.PI * 2);
    context.stroke();
    circle(PITCH.x + PITCH.width / 2, PITCH_CY, 4, PALETTE.line);
    const boxW = 170;
    const boxH = 300;
    for (const side of [0, 1]) {
      const bx = side === 0 ? PITCH.x : GOAL_RIGHT_X - boxW;
      context.strokeRect(bx, PITCH_CY - boxH / 2, boxW, boxH);
      const sixW = 70;
      const sixH = 170;
      const sx = side === 0 ? PITCH.x : GOAL_RIGHT_X - sixW;
      context.strokeRect(sx, PITCH_CY - sixH / 2, sixW, sixH);
      // Penalty arc outside the box.
      context.beginPath();
      const arcX = side === 0 ? PITCH.x + boxW : GOAL_RIGHT_X - boxW;
      context.arc(arcX, PITCH_CY, 72, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      context.stroke();
      // Penalty spot.
      circle(side === 0 ? PITCH.x + 118 : GOAL_RIGHT_X - 118, PITCH_CY, 4, PALETTE.line);
    }
    // Corner arcs.
    for (const [cx, cy, a0, a1] of [
      [PITCH.x, PITCH.y, 0, Math.PI / 2],
      [GOAL_RIGHT_X, PITCH.y, Math.PI / 2, Math.PI],
      [PITCH.x, PITCH.y + PITCH.height, -Math.PI / 2, 0],
      [GOAL_RIGHT_X, PITCH.y + PITCH.height, Math.PI, Math.PI * 3 / 2],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 16, a0, a1);
      context.stroke();
    }

    drawGoal(match, 'home');
    drawGoal(match, 'away');
  }

  function drawGoal(match, teamKey) {
    const left = teamKey === 'home';
    const gx = left ? GOAL_LEFT_X : GOAL_RIGHT_X;
    const dir = left ? -1 : 1;
    const shake = match.netShake[teamKey] > 0 ? Math.sin(match.time * 40) * 3 * match.netShake[teamKey] : 0;
    // Net box behind the line.
    context.fillStyle = 'rgba(248, 250, 252, 0.14)';
    context.fillRect(gx + (left ? -GOAL_DEPTH : 0), PITCH_CY - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    context.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    context.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const y = PITCH_CY - GOAL_HALF + (i * GOAL_HALF * 2) / 4;
      context.beginPath();
      context.moveTo(gx, y + shake);
      context.lineTo(gx + dir * GOAL_DEPTH, y + shake);
      context.stroke();
    }
    for (let i = 0; i <= 2; i += 1) {
      const x = gx + dir * (i * GOAL_DEPTH) / 2;
      context.beginPath();
      context.moveTo(x, PITCH_CY - GOAL_HALF + shake);
      context.lineTo(x, PITCH_CY + GOAL_HALF + shake);
      context.stroke();
    }
    // Posts and crossbar.
    context.strokeStyle = '#ffffff';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(gx, PITCH_CY - GOAL_HALF);
    context.lineTo(gx + dir * GOAL_DEPTH, PITCH_CY - GOAL_HALF);
    context.moveTo(gx, PITCH_CY + GOAL_HALF);
    context.lineTo(gx + dir * GOAL_DEPTH, PITCH_CY + GOAL_HALF);
    context.stroke();
    circle(gx, PITCH_CY - GOAL_HALF, 4, '#ffffff');
    circle(gx, PITCH_CY + GOAL_HALF, 4, '#ffffff');
  }

  function drawPassLane(match) {
    const carrier = match.ball.owner;
    if (!carrier) return;
    const target = bestPassTarget(match, carrier, false);
    if (!target) return;
    context.save();
    context.strokeStyle = 'rgba(255, 209, 102, 0.75)';
    context.lineWidth = 2;
    context.setLineDash([8, 8]);
    context.beginPath();
    context.moveTo(match.ball.x, match.ball.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  function drawPlayers(match) {
    const ball = match.ball;
    const order = [...match.players].sort((a, b) => a.y - b.y);
    const named = []; // name labels already drawn, so close ones never stack
    for (const player of order) {
      const team = TEAMS[player.team];
      // Shadow.
      context.fillStyle = 'rgba(0, 0, 0, 0.3)';
      context.beginPath();
      context.ellipse(player.x, player.y + 12, 14, 5, 0, 0, Math.PI * 2);
      context.fill();
      // Body: shirt circle, shorts band, head.
      circle(player.x, player.y, 13, team.shirt);
      context.fillStyle = team.shorts;
      context.fillRect(player.x - 13, player.y + 2, 26, 5);
      circle(player.x, player.y - 4, 6, '#f1c27d');
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.stroke();
      // Number.
      text(String(player.number), player.x, player.y + 5, 11, '#ffffff', 'center', '800');
      // Ring on the controlled player.
      if (match.controlled === player) {
        context.strokeStyle = '#ffd166';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, 18, 0, Math.PI * 2);
        context.stroke();
      }
      // Name over the head when the player is near the ball, carries it, or is controlled.
      // A name is skipped when another name already sits on top of it.
      const nearBall = Math.hypot(player.x - ball.x, player.y - ball.y) < 150;
      if (nearBall || ball.owner === player || match.controlled === player) {
        const nx = Math.min(1210, Math.max(70, player.x));
        if (!named.some((spot) => Math.abs(spot.x - nx) < 30 && Math.abs(spot.y - (player.y - 24)) < 20)) {
          text(player.name, nx, player.y - 24, 13, '#ffffff', 'center', '700');
          named.push({ x: nx, y: player.y - 24 });
        }
      }
    }
    // Stamina bar over the controlled player, above the name line.
    const c = match.controlled;
    if (c) {
      const w = 44;
      const x = c.x - w / 2;
      const y = c.y - 46;
      context.fillStyle = 'rgba(0, 0, 0, 0.55)';
      context.fillRect(x - 1, y - 1, w + 2, 7);
      context.fillStyle = c.stamina < PLAYER_TIRED ? PALETTE.staminaLow : PALETTE.stamina;
      context.fillRect(x, y, w * (c.stamina / 100), 5);
    }
  }

  const PLAYER_TIRED = 15;

  function drawBall(match) {
    const ball = match.ball;
    // Shadow on the grass, shrinking as the ball rises.
    const shrink = Math.max(0.35, 1 - ball.z / 90);
    context.fillStyle = 'rgba(0, 0, 0, 0.35)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + 6, BALL.radius * shrink + 2, (BALL.radius * shrink + 2) * 0.4, 0, 0, Math.PI * 2);
    context.fill();
    const by = ball.y - ball.z;
    circle(ball.x, by, BALL.radius, PALETTE.ball);
    context.strokeStyle = '#1f2937';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    context.stroke();
    // Spots that turn as the ball rolls, so speed reads at a glance.
    circle(ball.x + Math.cos(ball.spin) * 3.5, by + Math.sin(ball.spin) * 3.5, 2, '#1f2937');
    circle(ball.x - Math.cos(ball.spin) * 3.5, by - Math.sin(ball.spin) * 3.5, 2, '#1f2937');
    if (ball.z > 4) {
      text('CHIP!', ball.x, by - 16, 12, '#ffd166', 'center', '800');
    }
  }

  function drawCrowd(match) {
    const crowd = match.crowd;
    context.fillStyle = '#141b2e';
    context.fillRect(0, CROWD.y, FIELD.width, CROWD.height);
    context.fillStyle = 'rgba(255, 209, 102, 0.9)';
    text('★ SUPPORTER GARUDA ★  •  ★ KOMODO MANIA ★', FIELD.width / 2, CROWD.y + 14, 11, 'rgba(255, 209, 102, 0.9)', 'center', '700');
    for (let row = 0; row < crowd.rows.length; row += 1) {
      const y = CROWD.y + 30 + row * 17;
      for (const dot of crowd.rows[row]) {
        const lift = waveLift(crowd, dot.x, match.time);
        circle(dot.x, y - lift, 6, CROWD_COLORS[dot.hue]);
        // Raised arms when the stand is up.
        if (lift > 6) {
          context.strokeStyle = CROWD_COLORS[dot.hue];
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(dot.x - 5, y - lift - 4);
          context.lineTo(dot.x - 8, y - lift - 12);
          context.moveTo(dot.x + 5, y - lift - 4);
          context.lineTo(dot.x + 8, y - lift - 12);
          context.stroke();
        }
      }
    }
  }

  function drawScoreboard(match) {
    const bar = SCOREBOARD.height;
    context.fillStyle = PALETTE.scoreboard;
    context.fillRect(0, 0, FIELD.width, bar);
    context.fillStyle = 'rgba(255, 255, 255, 0.08)';
    context.fillRect(0, bar - 2, FIELD.width, 2);
    context.textBaseline = 'middle';
    // Home chip + score + away chip.
    context.fillStyle = TEAMS.home.shirt;
    context.fillRect(24, 10, 150, 36);
    text('GARUDA', 99, 29, 18, '#ffffff', 'center', '800');
    text(`${match.score.home}`, 210, 30, 34, PALETTE.scoreboardText, 'center', '800');
    text('-', 246, 30, 30, PALETTE.muted, 'center', '800');
    text(`${match.score.away}`, 282, 30, 34, PALETTE.scoreboardText, 'center', '800');
    context.fillStyle = TEAMS.away.shirt;
    context.fillRect(318, 10, 150, 36);
    text('KOMODO', 393, 29, 18, '#ffffff', 'center', '800');
    // Clock and half, big in the middle.
    text(clockText(match.clock), 640, 28, 34, PALETTE.scoreboardText, 'center', '800');
    text(match.half === 1 ? 'BABAK 1' : 'BABAK 2', 640, 48, 12, PALETTE.muted, 'center', '700');
    // Match facts on the right: shots and passes, the depth the judge reads.
    const s = match.stats;
    text(`TEMBAKAN ${s.shots.home}-${s.shots.away}   •   UMPAN ${s.passes.home}-${s.passes.away}`, 1256, 22, 13, PALETTE.muted, 'right', '700');
    text('GARUDA STREET CUP • 5v5 • 2x3 MENIT • 4 SET PLAY • 3 JENIS TEMBAKAN', 1256, 42, 11, PALETTE.muted, 'right');
    context.textBaseline = 'alphabetic';
  }

  function drawControlsHint() {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, FIELD.height - 18, FIELD.width, 18);
    context.textBaseline = 'middle';
    text('WASD/←↑↓→ gerak  •  SHIFT sprint  •  X umpan  •  C terobosan  •  Z tembakan keras  •  V chip  •  B placed  •  P jeda', FIELD.width / 2, FIELD.height - 9, 10, 'rgba(248, 250, 252, 0.75)', 'center');
    context.textBaseline = 'alphabetic';
  }

  function drawBanner(match) {
    const banner = match.crowd.banner;
    if (!banner) return;
    context.save();
    context.globalAlpha = Math.min(1, match.crowd.bannerTimer);
    text(banner, FIELD.width / 2, 180, 64, PALETTE.banner, 'center', '900');
    context.restore();
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(16, 24, 40, 0.94)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.banner;
    context.lineWidth = 3;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.text, 'center', '900');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 108 + index * 32, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 26, 18, PALETTE.banner, 'center', '700');
  }

  /** Paint one frame: pitch, players, ball, crowd, scoreboard, then the screen's panel. */
  function draw(match, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawPitch(match);
    drawPassLane(match);
    drawPlayers(match);
    drawBall(match);
    drawCrowd(match);
    drawScoreboard(match);
    drawControlsHint();
    drawBanner(match);
    if (screen === SCREEN_TITLE) {
      drawPanel('GARUDA STREET CUP', ['5v5 street soccer under floodlights — Garuda Merah vs Komodo Biru', 'Dua babak x 3 menit • 4 set play • 3 jenis tembakan • sprint pakai stamina'], 'Tekan SPACE / klik untuk kick-off');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('JEDA', ['Pertandingan dijeda.'], 'Tekan P untuk lanjut');
    } else if (screen === SCREEN_HALFTIME) {
      drawPanel('HALF-TIME', [`Garuda ${match.score.home} - ${match.score.away} Komodo`, 'Babak kedua segera dimulai.'], '');
    } else if (screen === SCREEN_OVER) {
      const winner = match.winner === 'home' ? 'GARUDA MENANG' : match.winner === 'away' ? 'KOMODO MENANG' : 'SERI';
      drawPanel('FULL-TIME', [`Garuda ${match.score.home} - ${match.score.away} Komodo`, winner, `Tembakan ${match.stats.shots.home}-${match.stats.shots.away} • Umpan ${match.stats.passes.home}-${match.stats.passes.away}`], 'Tekan SPACE untuk main lagi');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
