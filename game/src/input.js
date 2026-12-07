// Keyboard and pointer input. Held keys steer the controlled player; one-shot
// presses (pass, through ball, the three shots, start, pause) are queued as bit
// flags and taken once by the loop, so a press between two frames is never lost
// and never counted twice.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_THROUGH = 8;
export const ACTION_SHOOT_DRIVEN = 16;
export const ACTION_SHOOT_CHIP = 32;
export const ACTION_SHOOT_PLACED = 64;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const PASS = new Set(['KeyX']);
const THROUGH = new Set(['KeyC']);
const SHOOT_DRIVEN = new Set(['KeyZ']);
const SHOOT_CHIP = new Set(['KeyV']);
const SHOOT_PLACED = new Set(['KeyB']);

export function createInput(target) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) sprint = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (PASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (THROUGH.has(event.code)) {
      if (!event.repeat) actions |= ACTION_THROUGH;
    } else if (SHOOT_DRIVEN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SHOOT_DRIVEN;
    } else if (SHOOT_CHIP.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SHOOT_CHIP;
    } else if (SHOOT_PLACED.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SHOOT_PLACED;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The steering vector: -1..1 on each axis, 0 when idle or opposed. */
    direction() {
      return { x: (right ? 1 : 0) - (left ? 1 : 0), y: (down ? 1 : 0) - (up ? 1 : 0) };
    },
    sprinting() {
      return sprint;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
