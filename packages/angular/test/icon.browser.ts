// Icon, Angular implementation. The same suite runs in packages/react (only the import block differs): every
// contract scenario through the adapter, axe in every state, the keyboard, sizes, glyphs and forced colors.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { contract, iconNames, iconSizes } from '@teamcode/badgerds-contract/components/icon';
import { commands, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { ICON_GLYPHS, ICON_NAMES } from '@teamcode/badgerds-angular';
import { iconAdapter } from './adapter';
import { expectNoViolations } from './axe';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Mounts the icon through the adapter and returns its root element; unmounted after the test. */
async function mountIcon(props: Record<string, string>) {
  const adapter = iconAdapter();
  const handle = await adapter.mount(props as never);
  cleanups.push(() => handle.unmount());
  const svg = adapter.locate('root') as SVGSVGElement;
  expect(svg).not.toBeNull();
  return { adapter, svg };
}

const tokenPx = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

describe('icon contract scenarios', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(iconAdapter(), scenario)).diffs).toEqual([]);
    });
  }
});

describe('icon accessibility', () => {
  for (const scenario of contract.scenarios) {
    it(`has no axe violation: ${scenario.name} (${scenario.states.join(', ')})`, async () => {
      const { adapter } = await mountIcon(scenario.props as Record<string, string>);
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  for (const name of iconNames) {
    for (const label of [undefined, 'Label']) {
      it(`has no axe violation: "${name}" ${label ? 'labelled' : 'decorative'}`, async () => {
        const { adapter } = await mountIcon(label ? { name, label, size: 'md' } : { name, size: 'md' });
        await expectNoViolations(adapter.container!, { theme: 'dark' });
      });
    }
  }

  it('has no keyboard map and stays out of the tab order (so there is no focus ring to keep in .bds-focus-room)', async () => {
    expect(contract.keyboard).toEqual([]);
    const before = document.body.appendChild(document.createElement('button'));
    const after = document.body.appendChild(document.createElement('button'));
    before.textContent = 'Before';
    after.textContent = 'After';
    cleanups.push(() => (before.remove(), after.remove()));
    const { adapter, svg } = await mountIcon({ name: 'info', label: 'Information', size: 'md' });
    document.body.insertBefore(adapter.container!, after);
    before.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(after);
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.hasAttribute('tabindex')).toBe(false);
  });
});

describe('icon rendering', () => {
  it('exports exactly the glyph names of the contract', () => {
    expect([...ICON_NAMES]).toEqual([...iconNames]);
    expect(Object.keys(ICON_GLYPHS)).toEqual([...iconNames]);
  });

  for (const name of iconNames) {
    it(`draws "${name}" inline from its glyph, with no color of its own`, async () => {
      const { svg } = await mountIcon({ name, size: 'md' });
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
      const paths = [...svg.querySelectorAll('path')];
      expect(paths.map((p) => p.getAttribute('d'))).toEqual([...ICON_GLYPHS[name]]);
      for (const element of [svg, ...paths]) {
        expect(element.hasAttribute('fill')).toBe(false);
        expect(element.hasAttribute('stroke')).toBe(false);
        expect(element.hasAttribute('style')).toBe(false);
      }
    });
  }

  for (const size of ['sm', 'md', 'lg'] as const) {
    it(`size ${size} takes ${iconSizes[size]} from the tokens`, async () => {
      const { svg } = await mountIcon({ name: 'check', size });
      const box = svg.getBoundingClientRect();
      expect(`${box.width}px`).toBe(tokenPx(iconSizes[size]));
      expect(`${box.height}px`).toBe(tokenPx(iconSizes[size]));
    });
  }

  it('strokes with currentColor, so it follows the text color around it', async () => {
    const { adapter, svg } = await mountIcon({ name: 'check', size: 'md' });
    adapter.container!.style.color = 'var(--color-state-done)';
    const path = svg.querySelector('path')!;
    expect(getComputedStyle(path).stroke).toBe(getComputedStyle(adapter.container!).color);
    expect(getComputedStyle(path).fill).toBe('none');
  });

  it('stays visible in forced colors: the stroke is the forced text color (currentColor)', async () => {
    await commands.emulateForcedColors('active');
    cleanups.push(() => commands.emulateForcedColors('none'));
    expect(matchMedia('(forced-colors: active)').matches).toBe(true);
    const probe = document.body.appendChild(document.createElement('span'));
    probe.style.color = 'CanvasText';
    cleanups.push(() => probe.remove());
    const { adapter, svg } = await mountIcon({ name: 'warning', label: 'Warning', size: 'lg' });
    adapter.container!.style.color = 'var(--color-state-done)';
    const stroke = getComputedStyle(svg.querySelector('path')!).stroke;
    expect(stroke).toBe(getComputedStyle(svg).color);
    expect(stroke).toBe(getComputedStyle(probe).color);
    expect(stroke).not.toBe(getComputedStyle(document.body).backgroundColor);
  });
});
