// Ember Circuit — keyboard input.
// Logical actions, not key codes, so the rest of the game never cares whether
// the player uses arrows or WASD. Edge-triggered actions (pause, restart,
// mute) land in `pressed` and are cleared by the game loop once per frame.

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'drift',
  KeyP: 'pause',
  KeyR: 'restart',
  KeyM: 'mute',
  Escape: 'menu',
  Enter: 'confirm',
};

export function createInput() {
  const held = new Set();
  const pressed = new Set();
  let attached = false;

  function onKeyDown(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) pressed.add(action);
    held.add(action);
  }

  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    held.delete(action);
  }

  function onBlur() {
    held.clear();
  }

  return {
    /** True while the action's key is held down. */
    isDown(action) {
      return held.has(action);
    },
    /** True once, on the frame the action's key went down. */
    wasPressed(action) {
      return pressed.has(action);
    },
    /** The current driving controls as a plain object. */
    drive() {
      return {
        up: held.has('up'),
        down: held.has('down'),
        left: held.has('left'),
        right: held.has('right'),
        drift: held.has('drift'),
      };
    },
    /** Clear edge-triggered presses; the game loop calls this each frame. */
    endFrame() {
      pressed.clear();
    },
    /** Drop every held key, e.g. when a race starts so menu keys do not carry over. */
    clear() {
      held.clear();
      pressed.clear();
    },
    attach() {
      if (attached) return;
      attached = true;
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
    },
    detach() {
      if (!attached) return;
      attached = false;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      held.clear();
      pressed.clear();
    },
  };
}
