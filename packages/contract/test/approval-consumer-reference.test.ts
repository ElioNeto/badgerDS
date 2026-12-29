import { expect, it } from 'vitest';

type Decision = 'approve' | 'deny';
type Request = { id: string; version: number; status: 'pending' | Decision };

// A single-process test double: a production store must perform this check and write atomically.
class ReferenceStore {
  private request: Request = { id: 'request-1', version: 1, status: 'pending' };
  read(): Request { return { ...this.request }; }
  compareAndSet(id: string, version: number, decision: Decision): boolean {
    if (this.request.id !== id || this.request.version !== version || this.request.status !== 'pending') return false;
    this.request = { ...this.request, version: version + 1, status: decision };
    return true;
  }
}

async function applyDecision(store: ReferenceStore, actor: string, id: string, version: number, decision: Decision): Promise<boolean> {
  // The caller must obtain authorization from its own trusted service for each operation.
  if (actor !== 'authorized') return false;
  await Promise.resolve();
  return store.compareAndSet(id, version, decision);
}

it.each<readonly [Decision, Decision]>([['approve', 'deny'], ['deny', 'approve']])('accepts exactly one concurrent decision in order %s then %s', async (first, second) => {
  const store = new ReferenceStore();
  const results = await Promise.all([
    applyDecision(store, 'authorized', 'request-1', 1, first),
    applyDecision(store, 'authorized', 'request-1', 1, second),
  ]);
  expect(results.filter(Boolean)).toHaveLength(1);
  const winner = results[0] ? first : second;
  expect(store.read()).toEqual({ id: 'request-1', version: 2, status: winner });
});

it('rejects unauthorized, stale, unknown and repeated operations without changing state', async () => {
  const store = new ReferenceStore();
  expect(await applyDecision(store, 'other', 'request-1', 1, 'approve')).toBe(false);
  expect(await applyDecision(store, 'authorized', 'other-request', 1, 'approve')).toBe(false);
  expect(await applyDecision(store, 'authorized', 'request-1', 0, 'approve')).toBe(false);
  expect(await applyDecision(store, 'authorized', 'request-1', 1, 'deny')).toBe(true);
  expect(await applyDecision(store, 'authorized', 'request-1', 1, 'deny')).toBe(false);
  expect(store.read()).toEqual({ id: 'request-1', version: 2, status: 'deny' });
});
