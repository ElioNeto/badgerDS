import { describe, expect, it } from 'vitest';
import { runParity } from '../src/parity';
import type { Adapter, ComponentContract } from '../src/types';

interface SelectionImplementations {
  react(): Adapter<object>;
  angular(): Adapter<object>;
  reactForm(mode: 'controlled' | 'uncontrolled'): Adapter<object>;
  angularForm(mode: 'reactive' | 'template'): Adapter<object>;
  reactCss: string;
  angularCss: string;
}

export function selectionParity(contract: ComponentContract, suite: SelectionImplementations) {
  describe(`${contract.name} parity`, () => {
    for (const scenario of contract.scenarios) {
      it(scenario.name, async () => {
        const adapters = { react: suite.react(), angular: suite.angular() };
        expect(await runParity(contract, adapters, { scenarios: [scenario] })).toEqual([]);
      });
    }

    for (const scenario of contract.formScenarios!) {
      it(`four form bindings: ${scenario.name}`, async () => {
        const adapters = {
          'React controlled': suite.reactForm('controlled'),
          'React uncontrolled': suite.reactForm('uncontrolled'),
          'Angular reactive': suite.angularForm('reactive'),
          'Angular template': suite.angularForm('template'),
        };
        expect(await runParity(contract, adapters, { scenarios: [scenario] })).toEqual([]);
      });
    }

    it('ships the same stylesheet in both packages', () => {
      expect(suite.angularCss).toBe(suite.reactCss);
    });
  });
}
