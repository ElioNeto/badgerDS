import type { KeyBinding, StateSpec } from '../types';

export function state(name: string, description: string): StateSpec {
  return { name, description };
}

export function nativeControlStates(): StateSpec[] {
  return [
    state('focused', 'Has focus; the ring is drawn on :focus-visible inside .bds-focus-room.'),
    state('disabled', 'Native disabled.'),
  ];
}

export function keyBinding(key: string, target: string, effect: string, apg: string): KeyBinding {
  return { key, target, effect, apg };
}
