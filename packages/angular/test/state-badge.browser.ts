// State badge, Angular implementation. The same suite runs in packages/react (only the import block differs): every
// contract scenario through the adapter, axe in every state, the keyboard (none: the badge is not interactive), the
// glyph, the label and the colors of each state, and forced colors. The glyph silhouettes and the color-blind checks
// are in state-badge.glyphs.browser.ts.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { agentStates, contract, stateGlyphs } from '@teamcode/badgerds-contract/components/state-badge';
import { commands, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { ICON_GLYPHS, STATE_ICON_NAMES } from '@teamcode/badgerds-angular';
import { stateBadgeAdapter } from './adapter';
import { expectNoViolations } from './axe';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Mounts the badge through the adapter and returns its parts; unmounted after the test. */
async function mountBadge(props: Record<string, string>) {
  const adapter = stateBadgeAdapter();
  const handle = await adapter.mount(props as never);
  cleanups.push(() => handle.unmount());
  const root = adapter.locate('root') as HTMLElement;
  const icon = adapter.locate('icon') as SVGSVGElement;
  const label = adapter.locate('label') as HTMLElement;
  expect(root).not.toBeNull();
  expect(icon).not.toBeNull();
  expect(label).not.toBeNull();
  return { adapter, root, icon, label };
}

/** The computed value of a color token, read through a probe element. */
function tokenColor(token: string): string {
  const probe = document.body.appendChild(document.createElement('span'));
  probe.style.color = `var(${token})`;
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

describe('state badge contract scenarios', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(stateBadgeAdapter(), scenario)).diffs).toEqual([]);
    });
  }
});

describe('state badge accessibility', () => {
  for (const scenario of contract.scenarios) {
    it(`has no axe violation: ${scenario.name} (${scenario.states.join(', ')})`, async () => {
      const { adapter } = await mountBadge(scenario.props as Record<string, string>);
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  it('has no keyboard map and stays out of the tab order (so there is no focus ring to keep in .bds-focus-room)', async () => {
    expect(contract.keyboard).toEqual([]);
    const before = document.body.appendChild(document.createElement('button'));
    const after = document.body.appendChild(document.createElement('button'));
    before.textContent = 'Before';
    after.textContent = 'After';
    cleanups.push(() => (before.remove(), after.remove()));
    const { adapter, root } = await mountBadge({ state: 'running', label: 'Label' });
    document.body.insertBefore(adapter.container!, after);
    before.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(after);
    for (const element of [root, ...root.querySelectorAll('*')]) expect(element.hasAttribute('tabindex')).toBe(false);
  });
});

describe('state badge rendering', () => {
  it('maps every state to its own glyph, the one of the contract', () => {
    expect(STATE_ICON_NAMES).toEqual(stateGlyphs);
    expect(Object.keys(STATE_ICON_NAMES)).toEqual([...agentStates]);
    expect(new Set(Object.values(STATE_ICON_NAMES)).size).toBe(agentStates.length);
    expect(STATE_ICON_NAMES.denied).not.toBe(STATE_ICON_NAMES['limit-reached']);
  });

  for (const state of agentStates) {
    it(`"${state}" draws its glyph, shows only its label and fills with color.state.${state}`, async () => {
      const { root, icon, label } = await mountBadge({ state, label: `Label ${state}` });
      expect(root.getAttribute('data-state')).toBe(state);
      expect([...icon.querySelectorAll('path')].map((p) => p.getAttribute('d'))).toEqual([...ICON_GLYPHS[STATE_ICON_NAMES[state]]]);
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      // every visible text is the label prop: nothing built in
      expect(root.textContent).toBe(`Label ${state}`);
      expect(label.textContent).toBe(`Label ${state}`);
      const box = label.getBoundingClientRect();
      expect(box.width).toBeGreaterThan(0);
      expect(box.height).toBeGreaterThan(0);
      expect(getComputedStyle(label).visibility).toBe('visible');
      // colors only from tokens: the state fill, the on-state text, and the glyph in the text color
      expect(getComputedStyle(root).backgroundColor).toBe(tokenColor(`--color-state-${state}`));
      expect(getComputedStyle(root).color).toBe(tokenColor('--color-text-on-state'));
      expect(getComputedStyle(icon.querySelector('path')!).stroke).toBe(getComputedStyle(root).color);
    });
  }

  it('stays visible in forced colors: the fill is dropped, the boundary is the forced text color', async () => {
    await commands.emulateForcedColors('active');
    cleanups.push(() => commands.emulateForcedColors('none'));
    expect(matchMedia('(forced-colors: active)').matches).toBe(true);
    const probe = document.body.appendChild(document.createElement('span'));
    probe.style.color = 'CanvasText';
    cleanups.push(() => probe.remove());
    const { root, icon } = await mountBadge({ state: 'denied', label: 'Label' });
    const style = getComputedStyle(root);
    expect(style.borderTopStyle).toBe('solid');
    expect(parseFloat(style.borderTopWidth)).toBeGreaterThan(0);
    expect(style.borderTopColor).toBe(getComputedStyle(probe).color);
    expect(getComputedStyle(icon.querySelector('path')!).stroke).toBe(getComputedStyle(probe).color);
  });
});
