import { describe, expect, it, vi } from 'vitest';
import { composeRefs } from '../src/internal';

describe('composeRefs', () => {
  it('assigns the local ref and an object ref, and clears both on detach', () => {
    const local = { current: null as string | null };
    const forwarded = { current: null as string | null };
    const cleanup = composeRefs(local, forwarded)('el');
    expect(local.current).toBe('el');
    expect(forwarded.current).toBe('el');
    cleanup();
    expect(local.current).toBeNull();
    expect(forwarded.current).toBeNull();
  });

  it('preserves the cleanup returned by a React 19 callback ref and does not call it with null', () => {
    const local = { current: null as string | null };
    const inner = vi.fn();
    const forwarded = vi.fn((_node: string | null) => inner);
    const cleanup = composeRefs(local, forwarded)('el');
    expect(forwarded).toHaveBeenCalledExactlyOnceWith('el');
    cleanup();
    expect(inner).toHaveBeenCalledTimes(1);
    expect(forwarded).toHaveBeenCalledTimes(1);
    expect(local.current).toBeNull();
  });

  it('calls a callback ref with null on detach when it returned no cleanup', () => {
    const forwarded = vi.fn();
    const cleanup = composeRefs({ current: null }, forwarded)('el');
    cleanup();
    expect(forwarded).toHaveBeenLastCalledWith(null);
  });
});
