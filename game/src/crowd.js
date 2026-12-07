// The crowd: a strip of supporters under the pitch whose excitement rises with
// every shot and erupts on a goal — a wave rolls along the stand and the big
// banner goes up. State only; the renderer draws it.
import { FIELD } from './config.js';

export function createCrowd() {
  const rows = [];
  for (let row = 0; row < 3; row += 1) {
    const dots = [];
    for (let index = 0; index < 64; index += 1) {
      dots.push({ x: 24 + index * 19.4 + (row % 2) * 9, hue: (index * 7 + row * 13) % 4 });
    }
    rows.push(dots);
  }
  return { excitement: 0.25, wave: 0, waving: false, banner: '', bannerTimer: 0, rows };
}

/** A goal: the stand erupts and the banner goes up for a few seconds. */
export function crowdGoal(crowd, teamName) {
  crowd.excitement = 1;
  crowd.waving = true;
  crowd.wave = 0;
  crowd.banner = `GOOOL! ${teamName}`;
  crowd.bannerTimer = 2.6;
}

export function crowdCheer(crowd, amount) {
  crowd.excitement = Math.min(1, crowd.excitement + amount);
}

export function crowdUpdate(crowd, dt) {
  crowd.excitement = Math.max(0.2, crowd.excitement - dt * 0.12);
  if (crowd.waving) {
    crowd.wave += dt * 2.2;
    if (crowd.wave > 2.4) crowd.waving = false;
  }
  if (crowd.bannerTimer > 0) {
    crowd.bannerTimer -= dt;
    if (crowd.bannerTimer <= 0) crowd.banner = '';
  }
}

/** How high a supporter at stand position `x` jumps right now, in pixels. */
export function waveLift(crowd, x, t) {
  const wave = crowd.waving ? Math.max(0, Math.sin((x / FIELD.width - crowd.wave) * Math.PI * 2)) * 14 : 0;
  const bounce = crowd.excitement * Math.abs(Math.sin(t * 6 + x * 0.05)) * 4;
  return wave + bounce;
}
