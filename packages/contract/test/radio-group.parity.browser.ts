// Parity of the radio group (model step D). The plain scenarios run on the React and the Angular adapter; the form
// scenarios run on the four form bindings (React controlled and uncontrolled, Angular reactive and template-driven),
// and all of them must meet the expectation and observe the same thing: value, focus, ARIA, events, and the form's
// touched, validity and submitted data. The two copies of the stylesheet must also be identical.
import '@angular/compiler';
// The radios are drawn by the tokens (appearance: none); without them it has no size and a pointer cannot reach it.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import { describe, expect, it } from 'vitest';
import { radioGroupAdapter as angularGroup, radioGroupFormAdapter as angularForm } from '../../angular/test/adapter';
import angularCss from '../../angular/src/radio-group/radio-group.css?raw';
import { radioGroupAdapter as reactGroup, radioGroupFormAdapter as reactForm } from '../../react/test/adapter';
import reactCss from '../../react/src/radio-group/radio-group.css?raw';
import { contract } from '../src/components/radio-group.contract';
import { runParity } from '../src/parity';

describe('radio group parity', () => {
  it('React and Angular meet every scenario and observe the same thing', async () => {
    expect(await runParity(contract, { react: reactGroup(), angular: angularGroup() })).toEqual([]);
  });

  it('the four form bindings meet every form scenario and observe the same thing', async () => {
    const adapters = { 'react controlled': reactForm('controlled'), 'react uncontrolled': reactForm('uncontrolled'), 'angular reactive': angularForm('reactive'), 'angular template': angularForm('template') };
    expect(await runParity(contract, adapters, { scenarios: contract.formScenarios })).toEqual([]);
  });

  it('React and Angular style the radio group with the same stylesheet', () => {
    expect(angularCss).toBe(reactCss);
  });
});
