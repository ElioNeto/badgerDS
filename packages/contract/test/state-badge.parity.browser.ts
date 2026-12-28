// Parity of the state badge (model step D): every contract scenario runs on the React and on the Angular adapter, and
// both must meet the expectation and observe the same thing. The two copies of the stylesheet must also be identical,
// since the fill, the boundary and the layout are what the user sees and the observation does not cover pixels (the
// glyphs are compared in icon.parity.browser.ts).
import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { stateBadgeAdapter as angularBadge } from '../../angular/test/adapter';
import angularCss from '../../angular/src/state-badge/state-badge.css?raw';
import { stateBadgeAdapter as reactBadge } from '../../react/test/adapter';
import reactCss from '../../react/src/state-badge/state-badge.css?raw';
import { contract } from '../src/components/state-badge.contract';
import { runParity } from '../src/parity';

describe('state badge parity', () => {
  it('React and Angular meet every scenario and observe the same thing', async () => {
    expect(await runParity(contract, { react: reactBadge(), angular: angularBadge() })).toEqual([]);
  });

  it('React and Angular style the badge with the same stylesheet', () => {
    expect(angularCss).toBe(reactCss);
  });
});
