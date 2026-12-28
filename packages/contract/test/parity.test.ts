import { describe, expect, it } from 'vitest';
import { runParity } from '../src/parity';
import type { Adapter, ComponentContract, Handle, Observation, Step } from '../src/types';

type Props = { label?: string };

/** In-memory adapter of an image-like part; `role` and `focusOnClick` let a test simulate a diverging implementation. */
class FakeAdapter implements Adapter<Props> {
  private label: string | undefined;
  private focus: string | null = null;
  constructor(
    private readonly role = 'img',
    private readonly focusOnClick = false,
    private readonly extra: Record<string, string> = {},
  ) {}
  mount(props: Props): Handle {
    this.label = props.label;
    this.focus = null;
    return { unmount: () => undefined };
  }
  async act(step: Step): Promise<void> {
    if (step.kind === 'setProps') this.label = (step.props as Props).label;
    if (step.kind === 'click' && this.focusOnClick) this.focus = step.target;
  }
  observe(): Observation {
    const labelled = this.label !== undefined && this.label !== '';
    return {
      value: null,
      focus: this.focus,
      aria: { root: { role: labelled ? this.role : null, 'aria-label': labelled ? (this.label as string) : null, ...this.extra } },
      events: [],
    };
  }
}

const contract: ComponentContract = {
  name: 'glyph',
  parts: ['root'],
  props: [{ name: 'label', type: 'string', required: false, description: 'Accessible name.' }],
  events: [],
  states: [
    { name: 'decorative', description: 'No name.' },
    { name: 'labelled', description: 'Named image.' },
  ],
  keyboard: [],
  scenarios: [
    { name: 'decorative', states: ['decorative'], props: {}, steps: [], expect: { aria: { root: { role: null } } } },
    { name: 'labelled', states: ['labelled'], props: { label: 'A' }, steps: [{ kind: 'click', target: 'root' }], expect: { aria: { root: { role: 'img', 'aria-label': 'A' } } } },
  ],
};

describe('runParity', () => {
  it('returns [] when every adapter meets every expectation and they all observe the same thing', async () => {
    expect(await runParity(contract, { react: new FakeAdapter(), angular: new FakeAdapter() })).toEqual([]);
  });

  it('reports an adapter that misses an expectation, naming the scenario and the adapter', async () => {
    const failures = await runParity(contract, { react: new FakeAdapter(), angular: new FakeAdapter('presentation') });
    expect(failures).toContainEqual({
      scenario: 'labelled',
      adapter: 'angular',
      kind: 'expectation',
      diffs: [{ path: 'aria.root.role', a: 'img', b: 'presentation' }],
    });
  });

  it('reports a divergence the expectation does not cover, comparing each adapter with the first one', async () => {
    const failures = await runParity(contract, { react: new FakeAdapter(), angular: new FakeAdapter('img', true) });
    expect(failures).toEqual([{ scenario: 'labelled', adapter: 'angular', kind: 'parity', diffs: [{ path: 'focus', a: null, b: 'root' }] }]);
  });

  it('fails on an attribute only one adapter has, even when no scenario expects it (missing side reads null)', async () => {
    const failures = await runParity(contract, { react: new FakeAdapter(), angular: new FakeAdapter('img', false, { 'aria-describedby': 'hint' }) });
    expect(failures).toEqual(
      ['decorative', 'labelled'].map((scenario) => ({ scenario, adapter: 'angular', kind: 'parity', diffs: [{ path: 'aria.root.aria-describedby', a: null, b: 'hint' }] })),
    );
  });

  it('accepts a documented idiomatic divergence and fails on one that no longer happens', async () => {
    const divergences = [{ scenario: 'labelled', path: 'focus', reason: 'documented on the component page' }];
    expect(await runParity(contract, { react: new FakeAdapter(), angular: new FakeAdapter('img', true) }, { divergences })).toEqual([]);
    expect(await runParity(contract, { react: new FakeAdapter(), angular: new FakeAdapter() }, { divergences })).toEqual([
      { scenario: 'labelled', adapter: '*', kind: 'stale-divergence', diffs: [{ path: 'focus', a: undefined, b: undefined }] },
    ]);
  });

  it('refuses a divergence without a reason and fewer than two adapters', async () => {
    await expect(runParity(contract, { react: new FakeAdapter(), angular: new FakeAdapter() }, { divergences: [{ scenario: 'labelled', path: 'focus', reason: ' ' }] })).rejects.toThrow(/reason/);
    await expect(runParity(contract, { react: new FakeAdapter() })).rejects.toThrow(/two adapters/);
  });
});

describe('runParity with other scenarios', () => {
  it('runs the scenarios it is given (the form scenarios) instead of contract.scenarios', async () => {
    const formScenarios = [{ name: 'only this', states: ['labelled'], props: { label: 'B' }, steps: [], expect: { aria: { root: { 'aria-label': 'B' } } } }];
    expect(await runParity(contract, { a: new FakeAdapter(), b: new FakeAdapter() }, { scenarios: formScenarios })).toEqual([]);
    const failures = await runParity(contract, { a: new FakeAdapter(), b: new FakeAdapter('button') }, { scenarios: formScenarios });
    expect(failures.map((f) => `${f.scenario} ${f.adapter} ${f.kind}`)).toEqual(['only this b parity']);
  });
});
