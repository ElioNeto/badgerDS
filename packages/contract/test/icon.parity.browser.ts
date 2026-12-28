// Parity of the icon (model step D): every contract scenario runs on the React and on the Angular adapter, and both
// must meet the expectation and observe the same thing. The two copies of the glyphs and of the stylesheet must also be
// identical, since they are what the user sees and the observation does not cover pixels.
import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { iconAdapter as angularIcon } from '../../angular/test/adapter';
import { ICON_GLYPHS as angularGlyphs } from '../../angular/src/icon/glyphs';
import angularCss from '../../angular/src/icon/icon.css?raw';
import { iconAdapter as reactIcon } from '../../react/test/adapter';
import { ICON_GLYPHS as reactGlyphs } from '../../react/src/icon/glyphs';
import reactCss from '../../react/src/icon/icon.css?raw';
import { contract } from '../src/components/icon.contract';
import { runParity } from '../src/parity';

describe('icon parity', () => {
  it('React and Angular meet every scenario and observe the same thing', async () => {
    expect(await runParity(contract, { react: reactIcon(), angular: angularIcon() })).toEqual([]);
  });

  it('React and Angular draw the same glyphs with the same stylesheet', () => {
    expect(angularGlyphs).toEqual(reactGlyphs);
    expect(angularCss).toBe(reactCss);
  });
});
