// Parity of the button (model step D): every contract scenario runs on the React and on the Angular adapter, and both
// must meet the expectation and observe the same thing. The two copies of the stylesheet must also be identical, since
// the variants, sizes and states are what the user sees and the observation does not cover pixels.
import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { buttonAdapter as angularButton } from '../../angular/test/adapter';
import angularCss from '../../angular/src/button/button.css?raw';
import { buttonAdapter as reactButton } from '../../react/test/adapter';
import reactCss from '../../react/src/button/button.css?raw';
import { contract } from '../src/components/button.contract';
import { runParity } from '../src/parity';

describe('button parity', () => {
  it('React and Angular meet every scenario and observe the same thing', async () => {
    expect(await runParity(contract, { react: reactButton(), angular: angularButton() })).toEqual([]);
  });

  it('React and Angular style the button with the same stylesheet', () => {
    expect(angularCss).toBe(reactCss);
  });
});
