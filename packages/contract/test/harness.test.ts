import { describe, expect, it } from 'vitest';
import { runScenario } from '../src/harness';
import { compareObservations } from '../src/parity';
import type { Adapter, EmittedEvent, Handle, JsonValue, Observation, Scenario, Step } from '../src/types';

type ToggleProps = { checked?: boolean; label?: string };

/**
 * In-memory adapter for a minimal toggle with one named part (`root`). It stands in for a real
 * implementation so the harness can be tested without a browser or a framework. `ignore` lists the step
 * kinds the adapter silently drops, which is how a broken implementation is simulated.
 */
class FakeToggleAdapter implements Adapter<ToggleProps> {
  private checked = false;
  private label = '';
  private focused: string | null = null;
  private events: EmittedEvent[] = [];
  unmounted = 0;

  constructor(private readonly ignore: ReadonlySet<Step['kind']> = new Set()) {}

  mount(props: ToggleProps): Handle {
    this.checked = props.checked ?? false;
    this.label = props.label ?? '';
    this.focused = null;
    this.events = [];
    return { unmount: () => void (this.unmounted += 1) };
  }

  async act(step: Step): Promise<void> {
    if (this.ignore.has(step.kind)) return;
    if (step.kind === 'focus') this.focused = step.target;
    else if (step.kind === 'blur') this.focused = null;
    else if (step.kind === 'press' && step.key === ' ' && this.focused === 'root') this.toggle();
    else if (step.kind === 'click' && step.target === 'root') {
      this.focused = 'root';
      this.toggle();
    }
  }

  observe(): Observation {
    return {
      value: this.checked,
      focus: this.focused,
      aria: { root: { role: 'switch', 'aria-checked': String(this.checked), 'aria-label': this.label } },
      events: this.events,
    };
  }

  private toggle(): void {
    this.checked = !this.checked;
    this.events.push({ name: 'changed', detail: this.checked });
  }
}

const toggleOnSpace: Scenario = {
  name: 'Space toggles the switch',
  states: ['checked'],
  props: { label: 'Notifications' },
  steps: [
    { kind: 'focus', target: 'root' },
    { kind: 'press', key: ' ' },
  ],
  expect: {
    value: true,
    focus: 'root',
    aria: { root: { 'aria-checked': 'true' } },
    events: [{ name: 'changed', detail: true }],
  },
};

const base: Observation = {
  value: 'a',
  focus: 'root',
  aria: { root: { 'aria-expanded': 'false', 'aria-invalid': null } },
  events: [{ name: 'changed', detail: 'a' }],
};

describe('runScenario', () => {
  it('passes with no diffs when the adapter follows every step', async () => {
    const adapter = new FakeToggleAdapter();
    const result = await runScenario(adapter, toggleOnSpace);
    expect(result.scenario).toBe('Space toggles the switch');
    expect(result.diffs).toEqual([]);
    expect(result.observation.value).toBe(true);
    expect(adapter.unmounted).toBe(1);
  });

  it('reports a diff against the expectation when the adapter ignores a step', async () => {
    const result = await runScenario(new FakeToggleAdapter(new Set(['press'])), toggleOnSpace);
    expect(result.diffs.length).toBeGreaterThan(0);
    expect(result.diffs).toContainEqual({ path: 'value', a: true, b: false });
    expect(result.diffs).toContainEqual({ path: 'aria.root.aria-checked', a: 'true', b: 'false' });
  });

  it('unmounts even when a step throws', async () => {
    const adapter = new FakeToggleAdapter();
    adapter.act = async () => {
      throw new Error('boom');
    };
    await expect(runScenario(adapter, toggleOnSpace)).rejects.toThrow('boom');
    expect(adapter.unmounted).toBe(1);
  });

  it('takes a snapshot, so later changes in the adapter do not leak into the result', async () => {
    const adapter = new FakeToggleAdapter();
    const result = await runScenario(adapter, toggleOnSpace);
    await adapter.act({ kind: 'click', target: 'root' });
    expect(result.observation.events).toEqual([{ name: 'changed', detail: true }]);
  });

  it('rejects an observation that is not plain JSON', async () => {
    const adapter = new FakeToggleAdapter();
    adapter.observe = () => ({ ...base, value: undefined as unknown as JsonValue });
    await expect(runScenario(adapter, toggleOnSpace)).rejects.toThrow(/observation\.value/);
  });
});

describe('compareObservations', () => {
  it('returns [] for two identical adapters running the same scenario', async () => {
    const a = await runScenario(new FakeToggleAdapter(), toggleOnSpace);
    const b = await runScenario(new FakeToggleAdapter(), toggleOnSpace);
    expect(compareObservations(a.observation, b.observation)).toEqual([]);
  });

  it('returns a non-empty Diff list when one adapter ignores a step', async () => {
    const a = await runScenario(new FakeToggleAdapter(), toggleOnSpace);
    const b = await runScenario(new FakeToggleAdapter(new Set(['focus'])), toggleOnSpace);
    const diffs = compareObservations(a.observation, b.observation);
    expect(diffs.length).toBeGreaterThan(0);
    expect(diffs).toContainEqual({ path: 'focus', a: 'root', b: null });
    expect(diffs).toContainEqual({ path: 'events.length', a: 1, b: 0 });
  });

  it('ignores key order in objects but not the order of emitted events', () => {
    const reordered: Observation = { events: base.events, aria: { root: { 'aria-invalid': null, 'aria-expanded': 'false' } }, focus: 'root', value: 'a' };
    expect(compareObservations(base, reordered)).toEqual([]);

    const two = { ...base, events: [{ name: 'input', detail: 'a' }, { name: 'changed', detail: 'a' }] };
    const swapped = { ...base, events: [{ name: 'changed', detail: 'a' }, { name: 'input', detail: 'a' }] };
    expect(compareObservations(two, swapped)).toEqual([
      { path: 'events[0].name', a: 'input', b: 'changed' },
      { path: 'events[1].name', a: 'changed', b: 'input' },
    ]);
  });

  it('reports a missing ARIA attribute and a missing part, telling null from absent', () => {
    const missingAttr: Observation = { ...base, aria: { root: { 'aria-expanded': 'false' } } };
    expect(compareObservations(base, missingAttr)).toEqual([{ path: 'aria.root.aria-invalid', a: null, b: undefined }]);

    const extraPart: Observation = { ...base, aria: { ...base.aria, listbox: { role: 'listbox' } } };
    expect(compareObservations(base, extraPart)).toEqual([{ path: 'aria.listbox', a: undefined, b: { role: 'listbox' } }]);
  });

  it('is JSON-serializable on both sides: a round trip changes nothing', () => {
    const copy = JSON.parse(JSON.stringify(base)) as Observation;
    expect(compareObservations(base, copy)).toEqual([]);
  });
});

describe('form observations', () => {
  const form = { touched: true, valid: false, submitted: [['accept', 'on']] as [string, string][] };

  it('checks only the form fields an expectation gives', async () => {
    const adapter = new FakeToggleAdapter();
    const observe = adapter.observe.bind(adapter);
    adapter.observe = () => ({ ...observe(), form });
    const result = await runScenario(adapter, { ...toggleOnSpace, expect: { form: { touched: false, submitted: [['accept', 'on']] } } });
    expect(result.diffs).toEqual([{ path: 'form.touched', a: false, b: true }]);
  });

  it('reports an expected form field when the adapter observes no form', async () => {
    const result = await runScenario(new FakeToggleAdapter(), { ...toggleOnSpace, expect: { form: { valid: true } } });
    expect(result.diffs).toEqual([{ path: 'form.valid', a: true, b: undefined }]);
  });

  it('rejects a form observation of the wrong shape', async () => {
    const adapter = new FakeToggleAdapter();
    const observe = adapter.observe.bind(adapter);
    adapter.observe = () => ({ ...observe(), form: { ...form, touched: 'yes' as unknown as boolean } });
    await expect(runScenario(adapter, toggleOnSpace)).rejects.toThrow(/observation\.form\.touched/);
  });

  it('compares the form of two observations', () => {
    expect(compareObservations({ ...base, form }, { ...base, form: { ...form, submitted: null } })).toEqual([
      { path: 'form.submitted', a: [['accept', 'on']], b: null },
    ]);
  });
});
