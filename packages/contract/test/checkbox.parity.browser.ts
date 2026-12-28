// Parity of the checkbox (model step D). The plain scenarios run on the React and the Angular adapter; the form
// scenarios run on the four form bindings (React controlled and uncontrolled, Angular reactive and template-driven),
// and all of them must meet the expectation and observe the same thing: value, focus, ARIA, events, and the form's
// touched, validity and submitted data. The two copies of the stylesheet must also be identical.
import '@angular/compiler';
// The box is drawn by the tokens (appearance: none); without them it has no size and a pointer cannot reach it.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import { describe, expect, it } from 'vitest';
import { checkboxAdapter as angularCheckbox, checkboxFormAdapter as angularForm } from '../../angular/test/adapter';
import angularCss from '../../angular/src/checkbox/checkbox.css?raw';
import { checkboxAdapter as reactCheckbox, checkboxFormAdapter as reactForm } from '../../react/test/adapter';
import reactCss from '../../react/src/checkbox/checkbox.css?raw';
import { contract } from '../src/components/checkbox.contract';
import { runParity } from '../src/parity';

describe('checkbox parity', () => {
  it('React and Angular meet every scenario and observe the same thing', async () => {
    expect(await runParity(contract, { react: reactCheckbox(), angular: angularCheckbox() })).toEqual([]);
  });

  it('the four form bindings meet every form scenario and observe the same thing', async () => {
    const adapters = { 'react controlled': reactForm('controlled'), 'react uncontrolled': reactForm('uncontrolled'), 'angular reactive': angularForm('reactive'), 'angular template': angularForm('template') };
    expect(await runParity(contract, adapters, { scenarios: contract.formScenarios })).toEqual([]);
  });

  it('React and Angular style the checkbox with the same stylesheet', () => {
    expect(angularCss).toBe(reactCss);
  });
});
