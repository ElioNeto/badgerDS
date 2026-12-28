import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { describe, expect, it, onTestFinished } from 'vitest';
import { userEvent } from 'vitest/browser';
import { buttonTests } from '../../contract/test/component-browser-suites';
import { buttonAdapter } from './adapter';
import { expectNoViolations } from './axe';

const mountButton = buttonTests({ createAdapter: buttonAdapter, expectNoViolations });

describe('button click propagation', () => {
  it('does not propagate a loading activation to an ancestor', async () => {
    const { adapter, button } = await mountButton({ label: 'Save', loading: true });
    let calls = 0;
    button.parentElement!.addEventListener('click', () => { calls += 1; });
    const ancestor = document.createElement('div');
    adapter.container!.before(ancestor);
    ancestor.append(adapter.container!);
    onTestFinished(() => ancestor.remove());
    ancestor.addEventListener('click', () => { calls += 1; });
    await userEvent.click(button);
    expect(calls).toBe(0);
  });

  it('does not propagate a click on content inside a disabled button', async () => {
    const { adapter, button } = await mountButton({ label: 'Save', disabled: true });
    let calls = 0;
    adapter.container!.addEventListener('click', () => { calls += 1; });
    (button.querySelector('.bds-button__label') as HTMLElement).click();
    expect(calls).toBe(0);
  });
});
