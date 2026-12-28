import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { buttonTests } from '../../contract/test/component-browser-suites';
import { buttonAdapter } from './adapter';
import { expectNoViolations } from './axe';

const mountButton = buttonTests({ createAdapter: buttonAdapter, expectNoViolations });

describe('button click propagation', () => {
  it('does not propagate clicks on focus-room padding or loading activations', async () => {
    for (const props of [{}, { disabled: true }, { loading: true }]) {
      const { adapter, button } = await mountButton({ label: 'Save', ...props });
      let calls = 0;
      adapter.container!.addEventListener('click', () => { calls += 1; });
      (button.parentElement as HTMLElement).click();
      if (props.loading) await userEvent.click(button);
      if (props.disabled) (button.querySelector('.bds-button__label') as HTMLElement).click();
      expect(calls).toBe(0);
    }
  });
});
