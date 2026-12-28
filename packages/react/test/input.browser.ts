import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { contract } from '@teamcode/badgerds-contract/components/input';
import { runScenario } from '@teamcode/badgerds-contract';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { formModes, inputAdapter, inputFormAdapter } from './adapter';
import { expectNoViolations } from './axe';

describe('React Input', () => {
  let descriptions: HTMLElement;
  beforeEach(() => {
    descriptions = document.body.appendChild(document.createElement('div'));
    for (const [id, text] of Object.entries({
      'input-hint': 'Use a short title.',
      'input-error': 'A title is required.',
      'input-count': 'Character count.',
    })) {
      const element = descriptions.appendChild(document.createElement('span'));
      element.id = id;
      element.textContent = text;
    }
  });
  afterEach(() => descriptions.remove());

  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(inputAdapter(), scenario)).diffs).toEqual([]);
    });
  }

  const axeCases = [
    ...contract.scenarios.map((scenario) => ({ scenario, create: inputAdapter })),
    ...contract.formScenarios!.map((scenario) => ({ scenario, create: () => inputFormAdapter('controlled') })),
  ];
  for (const { scenario, create } of axeCases) {
    it(`has no dark-theme axe violations: ${scenario.name}`, async () => {
      const adapter = create();
      const handle = await adapter.mount({ label: 'Title', ...scenario.props });
      try {
        for (const step of scenario.steps) await adapter.act(step);
        await expectNoViolations(adapter.container!, { theme: 'dark' });
      } finally {
        await handle.unmount();
      }
    });
  }

  it('shows a keyboard focus ring and offers a target at least 24px on both axes', async () => {
    const before = descriptions.appendChild(document.createElement('button'));
    const adapter = inputAdapter();
    const handle = await adapter.mount({ label: 'Title' });
    try {
      const field = adapter.locate('root')!;
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(field);
      expect(focusRing(field)).toEqual({ drawn: true, inset: false, inRoom: true });
      expect(Number.parseFloat(getComputedStyle(field).outlineWidth)).toBeGreaterThanOrEqual(2);
      const box = field.getBoundingClientRect();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    } finally {
      await handle.unmount();
    }
  });
  for (const mode of formModes) {
    for (const scenario of contract.formScenarios!) {
      it(`${mode}: ${scenario.name}`, async () => {
        expect((await runScenario(inputFormAdapter(mode), scenario)).diffs).toEqual([]);
      });
    }
  }
});
