import { describe, expect, it } from 'vitest';
import { anyVisible, isVisible, type NodeLike, type VisibilityEnv } from './visibility';

type Fake = NodeLike & { id: string; display?: string; rects?: number };

function el(id: string, init: { hidden?: boolean; aria?: string; display?: string; rects?: number } = {}, parent: Fake | null = null): Fake {
  return {
    id,
    hidden: init.hidden ?? false,
    display: init.display ?? 'block',
    rects: init.rects ?? 1,
    parentNode: parent,
    getAttribute: (name) => (name === 'aria-hidden' ? (init.aria ?? null) : null),
  };
}

const env: VisibilityEnv<Fake> = {
  computedStyle: (e) => ({ display: e.display ?? 'block', visibility: 'visible' }),
  rectCount: (e) => e.rects ?? 0,
};

describe('effective visibility', () => {
  it('is visible when any occurrence is visible, even if the first one is hidden', () => {
    const hiddenFirst = el('a', { hidden: true });
    const second = el('b');
    expect(isVisible(hiddenFirst, env)).toBe(false);
    expect(anyVisible([hiddenFirst, second], env)).toBe(true);
    expect(anyVisible([hiddenFirst, el('c', { display: 'none' })], env)).toBe(false);
    expect(anyVisible([], env)).toBe(false);
  });

  it('interprets aria-hidden by value: only "true" hides', () => {
    expect(isVisible(el('t', { aria: 'true' }), env)).toBe(false);
    expect(isVisible(el('f', { aria: 'false' }), env)).toBe(true);
    expect(isVisible(el('none'), env)).toBe(true);
    // inherited from an ancestor
    expect(isVisible(el('child', {}, el('p', { aria: 'true' })), env)).toBe(false);
    expect(isVisible(el('child', {}, el('p', { aria: 'false' })), env)).toBe(true);
  });

  it('is not visible when not rendered', () => {
    expect(isVisible(el('r', { rects: 0 }), env)).toBe(false);
    expect(isVisible(null, env)).toBe(false);
  });
});
