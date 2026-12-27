// Focus, prefers-reduced-motion and forced-colors, against the PACKAGED css: the tokens.css and a11y.css that
// buildTokens writes (built here into a temporary directory), never the sources. The browser is Chromium through
// Playwright (the install the other browser suites use). Pixel checks sample a real screenshot.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchChromium, pageHtml, probeRing, ringIsExposed, rgbOf } from '../browser-fixture/fixture.mjs';
import { buildTokens } from '../scripts/build.mjs';
import { contrastRatio } from '../src/contrast';
import { cleanup, realSrcDir, tempDir } from './fixtures';

type Nested = { [key: string]: Nested | string };

const surfaces = ['base', 'subtle', 'raised', 'overlay', 'highest'];
const states = ['running', 'awaiting-approval', 'denied', 'limit-reached', 'done', 'account-switched'];

let browser: Browser;
let tokensCss: string;
let a11yCss: string;
let tokens: Nested;

const at = (path: string): string => {
  let node: Nested | string = tokens;
  for (const key of path.split('.')) {
    if (typeof node === 'string' || !(key in node)) throw new Error(`token ${path} not found`);
    node = node[key]!;
  }
  if (typeof node !== 'string') throw new Error(`token ${path} is a group`);
  return node;
};

beforeAll(async () => {
  const out = join(tempDir(), 'dist');
  await buildTokens({ srcDir: realSrcDir, outDir: out });
  tokensCss = readFileSync(join(out, 'tokens.css'), 'utf8');
  a11yCss = readFileSync(join(out, 'a11y.css'), 'utf8');
  tokens = JSON.parse(readFileSync(join(out, 'tokens.json'), 'utf8')) as Nested;
  browser = await launchChromium();
}, 90_000);

afterAll(async () => {
  await browser?.close();
  cleanup();
});

async function open(body: string, media: Parameters<Page['emulateMedia']>[0] = {}): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.emulateMedia(media);
  await page.setContent(pageHtml({ tokensCss, a11yCss, body }));
  return page;
}

describe('focus tokens and packaged css', () => {
  it('focus ring is 2px and reaches 3:1', () => {
    expect(at('focus.width')).toBe('2px');
    expect(at('focus.offset')).toBe('2px');
    for (const ring of ['focus.ring.on-surface', 'focus.ring.on-state']) {
      for (const surface of surfaces) {
        expect(contrastRatio(at(ring), at(`color.surface.${surface}`)), `${ring} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
    // the packaged css draws it with those tokens, as an outline (never inset, never a clipped box-shadow)
    expect(a11yCss).toContain('outline: var(--focus-width) solid var(--focus-ring-on-surface);');
    expect(a11yCss).toContain('outline-offset: var(--focus-offset);');
    expect(a11yCss).toContain('outline-color: var(--focus-ring-on-state);');
    const rules = a11yCss.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).not.toMatch(/inset|box-shadow|outline-offset:\s*-/);
  });

  it('the packaged css is deterministic, LF and takes every color from tokens or system colors', () => {
    expect(a11yCss).not.toContain('\r');
    expect(a11yCss.endsWith('\n') && !a11yCss.endsWith('\n\n')).toBe(true);
    // every custom property it reads is a published token or one it defines
    const defined = new Set([...tokensCss.matchAll(/(--[\w-]+):/g), ...a11yCss.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
    const rules = a11yCss.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const use of rules.matchAll(/var\((--[\w-]+)/g)) expect(defined.has(use[1]!), use[1]).toBe(true);
  });
});

describe('browser: focus, forced colors and reduced motion on the packaged css', () => {
  const controls = `
    <div style="position:absolute;left:40px;top:40px;display:flex;gap:24px;align-items:center">
      <button id="button" class="bds-control bds-focus" style="width:80px;height:32px">Run</button>
      <input id="input" class="bds-control bds-focus" style="width:120px;height:32px" value="name">
      <a id="link" href="#x" class="bds-focus" style="width:60px;height:32px;display:inline-block">Link</a>
      <button id="fill" class="bds-control bds-focus bds-state-fill" data-state="running" style="width:80px;height:32px">Run</button>
    </div>`;

  /** Tabs through the four controls and reports the computed outline of each focused one. */
  async function outlines(page: Page) {
    const rows: Record<string, { style: string; width: string; offset: string; color: string; focusVisible: boolean }> = {};
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      const row = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const cs = getComputedStyle(el);
        return { id: el.id, style: cs.outlineStyle, width: cs.outlineWidth, offset: cs.outlineOffset, color: cs.outlineColor, focusVisible: el.matches(':focus-visible') };
      });
      rows[row.id] = row;
    }
    return rows;
  }
  const colorOf = (page: Page, css: string): Promise<string> =>
    page.evaluate((value) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      document.body.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
    }, css);
  const rgbString = (hex: string): string => `rgb(${rgbOf(hex).join(', ')})`;

  it('without forced colors the ring uses the tokens (accent on surfaces, white on a state fill)', async () => {
    const page = await open(controls);
    const rows = await outlines(page);
    for (const id of ['button', 'input', 'link']) {
      expect(rows[id], id).toMatchObject({ style: 'solid', width: '2px', offset: '2px', color: rgbString(at('focus.ring.on-surface')), focusVisible: true });
    }
    expect(rows.fill).toMatchObject({ style: 'solid', width: '2px', offset: '2px', color: rgbString(at('focus.ring.on-state')) });
    await page.close();
  });

  const visible = (row: { style: string; width: string; offset: string; color: string; focusVisible: boolean }, highlight: string, canvas: string): boolean =>
    row.style === 'solid' && row.width === '2px' && row.offset === '2px' && row.color === highlight && row.color !== canvas && row.focusVisible;

  it('forced-colors: active keeps a visible outline on controls', async () => {
    const page = await open(controls, { forcedColors: 'active' });
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    const highlight = await colorOf(page, 'Highlight');
    const canvas = await colorOf(page, 'Canvas');
    expect(highlight).not.toBe(canvas);
    const rows = await outlines(page);
    expect(Object.keys(rows).sort()).toEqual(['button', 'fill', 'input', 'link']);
    for (const [id, row] of Object.entries(rows)) expect(visible(row, highlight, canvas), `${id}: ${JSON.stringify(row)}`).toBe(true);
    // a state-filled control keeps a boundary when forced colors drop its fill
    const boundary = await page.evaluate(() => {
      const cs = getComputedStyle(document.getElementById('fill')!);
      return { style: cs.borderTopStyle, width: cs.borderTopWidth, color: cs.borderTopColor };
    });
    expect(boundary.style).toBe('solid');
    expect(parseFloat(boundary.width)).toBeGreaterThanOrEqual(1);
    expect(boundary.color).toBe(await colorOf(page, 'CanvasText'));
    await page.close();
  });

  it('forced-colors: a control that loses its outline fails the same visibility check (the check is not vacuous)', async () => {
    const altered = controls.replace('id="button" class="bds-control bds-focus" style="width:80px;height:32px"', 'id="button" class="bds-control bds-focus" style="width:80px;height:32px;outline:none"');
    expect(altered).not.toBe(controls);
    expect(altered.match(/id="button"[^>]*>/)![0].match(/style=/g)).toHaveLength(1);
    const page = await open(altered, { forcedColors: 'active' });
    const highlight = await colorOf(page, 'Highlight');
    const canvas = await colorOf(page, 'Canvas');
    const rows = await outlines(page);
    expect(visible(rows.button!, highlight, canvas)).toBe(false);
    for (const id of ['input', 'link', 'fill']) expect(visible(rows[id]!, highlight, canvas), id).toBe(true);
    await page.close();
  });
  const durations = (value: string): string[] => value.split(',').map((s) => s.trim());
  const motion = `
    <div style="position:absolute;left:40px;top:40px">
      <button id="control" class="bds-control" style="width:80px;height:32px">Run</button>
      <div id="transition" class="bds-transition" style="width:40px;height:40px">t</div>
      <span id="spin" class="bds-spin" style="display:inline-block;width:16px;height:16px">s</span>
    </div>`;
  const motionOf = (page: Page) =>
    page.evaluate(() => {
      const read = (id: string) => {
        const cs = getComputedStyle(document.getElementById(id)!);
        return { transition: cs.transitionDuration, delay: cs.transitionDelay, animation: cs.animationDuration, animationName: cs.animationName, running: document.getElementById(id)!.getAnimations().length };
      };
      return { control: read('control'), transition: read('transition'), spin: read('spin') };
    });

  it('prefers-reduced-motion: no-preference keeps the transitions and the spinner (so the reduce check is not vacuous)', async () => {
    const page = await open(motion, { reducedMotion: 'no-preference' });
    const m = await motionOf(page);
    expect(durations(m.control.transition).some((d) => d !== '0s')).toBe(true);
    expect(durations(m.transition.transition).some((d) => d !== '0s')).toBe(true);
    expect(m.spin.animationName).toBe('bds-spin');
    expect(m.spin.animation).not.toBe('0s');
    expect(m.spin.running).toBeGreaterThan(0);
    await page.close();
  });

  it('prefers-reduced-motion: reduce removes transitions', async () => {
    const page = await open(motion, { reducedMotion: 'reduce' });
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    const m = await motionOf(page);
    for (const id of ['control', 'transition'] as const) {
      expect(durations(m[id].transition).every((d) => d === '0s'), `${id} transition ${m[id].transition}`).toBe(true);
      expect(durations(m[id].delay).every((d) => d === '0s'), `${id} delay ${m[id].delay}`).toBe(true);
    }
    expect(m.spin.animationName === 'none' || durations(m.spin.animation).every((d) => d === '0s')).toBe(true);
    expect(m.spin.running).toBe(0);
    await page.close();
  });

  // Author decision (F1): focus.ring.on-state (white, 2px) is NEVER inset and NEVER clippable. The 2px gap
  // between the control and the ring exposes the adjacent surface; the ring pixels are the ring color.
  // SUPPORTED COMPOSITION (a11y.css): a focusable control sits in a `.bds-focus-room` wrapper, which reserves
  // --bds-focus-room (focus offset + focus width = 4px) around it. The wrapper is transparent, so the gap shows
  // whatever surface is behind it, and the outline stays inside the wrapper's box, so a clipping ancestor
  // (overflow:hidden) cannot cut it. These tests use ONLY the packaged css: the host adds no padding.
  describe('the on-state ring leaves a gap that exposes the adjacent surface (supported composition)', () => {
    const host = (inner: string) =>
      `<div id="host" style="position:absolute;left:40px;top:40px;display:inline-block;overflow:hidden;background:var(--color-surface-SURFACE)">${inner}</div>`;
    const button = (state: string) => `<button id="control" class="bds-control bds-focus bds-state-fill" data-state="${state}" style="display:block;width:80px;height:32px;margin:0;border-radius:0">Run</button>`;
    const supported = (state: string) => host(`<div id="room" class="bds-focus-room">${button(state)}</div>`);
    const unsupported = (state: string) => host(button(state));
    const expected = (surface: string, state: string) => ({ surface: rgbOf(at(`color.surface.${surface}`)), ring: rgbOf(at('focus.ring.on-state')), fill: rgbOf(at(`color.state.${state}`)) });
    const focusAndProbe = async (page: Page) => {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('control');
      return probeRing(page, '#control', { width: 2, offset: 2 });
    };

    it('the wrapper reserves the gap plus the ring (offset + width) on every side, from the tokens', async () => {
      const page = await open(supported('running').replace('SURFACE', 'base'));
      const sizes = await page.evaluate(() => {
        const room = document.getElementById('room')!.getBoundingClientRect();
        const control = document.getElementById('control')!.getBoundingClientRect();
        const cs = getComputedStyle(document.getElementById('room')!);
        return { left: control.left - room.left, right: room.right - control.right, top: control.top - room.top, bottom: room.bottom - control.bottom, padding: cs.paddingTop };
      });
      expect(sizes).toEqual({ left: 4, right: 4, top: 4, bottom: 4, padding: '4px' });
      expect(a11yCss).toContain('--bds-focus-room: calc(var(--focus-offset) + var(--focus-width));');
      await page.close();
    });

    for (const surface of surfaces) {
      it(`on surface ${surface}, every state fill, inside overflow:hidden: gap pixels are the surface, ring pixels are the ring color`, async () => {
        for (const state of states) {
          const page = await open(supported(state).replace('SURFACE', surface));
          const probe = await focusAndProbe(page);
          const want = expected(surface, state);
          expect(probe.gap, `${state} gap`).toEqual(Array(4 * 2).fill(want.surface));
          expect(probe.ring, `${state} ring`).toEqual(Array(4 * 2).fill(want.ring));
          expect(probe.fill, `${state} fill`).toEqual(want.fill);
          expect(ringIsExposed(probe, want)).toBe(true);
          await page.close();
        }
      });
    }

    it('negative: without the supported composition, a clipping container (overflow:hidden) is detected by the same check', async () => {
      const want = expected('base', 'running');
      const clipped = await open(unsupported('running').replace('SURFACE', 'base'));
      const probe = await focusAndProbe(clipped);
      expect(ringIsExposed(probe, want)).toBe(false);
      expect(probe.ring).not.toEqual(Array(8).fill(want.ring));
      await clipped.close();
      // 1px of padding is not enough either
      const tight = await open(unsupported('running').replace('SURFACE', 'base').replace('overflow:hidden', 'overflow:hidden;padding:1px'));
      expect(ringIsExposed(await focusAndProbe(tight), want)).toBe(false);
      await tight.close();
    });

    // SUPPORTED CONTRACT, stated exactly (a11y.css comment, ADR-0002): the wrapper `.bds-focus-room` is the unit that
    // must not be clipped, and the room it reserves is its OWN padding. A clipping ancestor must be at least as large
    // as the wrapper (here 80px + 2 x 4px = 88px wide, 32px + 2 x 4px = 40px high); one smaller than the wrapper clips
    // the ring and the gap. Nothing more is claimed.
    it('a clipping host exactly the size of the wrapper (88 x 40) shows the full ring and gap on every side', async () => {
      const want = expected('base', 'running');
      const page = await open(supported('running').replace('SURFACE', 'base').replace('overflow:hidden', 'overflow:hidden;width:88px;height:40px'));
      const size = await page.evaluate(() => {
        const room = document.getElementById('room')!.getBoundingClientRect();
        return { width: room.width, height: room.height };
      });
      expect(size).toEqual({ width: 88, height: 40 });
      expect(ringIsExposed(await focusAndProbe(page), want)).toBe(true);
      await page.close();
    });

    it('negative: a clipping host smaller than the wrapper (86 wide, or 38 high) is detected by the same predicate', async () => {
      const want = expected('base', 'running');
      for (const size of ['width:86px;height:40px', 'width:88px;height:38px']) {
        const page = await open(supported('running').replace('SURFACE', 'base').replace('overflow:hidden', `overflow:hidden;${size}`));
        expect(ringIsExposed(await focusAndProbe(page), want), size).toBe(false);
        await page.close();
      }
    });

    it('negative: an inset ring (drawn over the control) is detected as well', async () => {
      const want = expected('base', 'running');
      const inset = await open(supported('running').replace('SURFACE', 'base'));
      await inset.addStyleTag({ content: '.bds-focus:focus-visible { outline-offset: calc(var(--focus-width) * -1) !important; }' });
      expect(ringIsExposed(await focusAndProbe(inset), want)).toBe(false);
      await inset.close();
    });
  });
});