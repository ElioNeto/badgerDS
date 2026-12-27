// Real WebView2 smoke for the four variants (A React, A Angular, B React, B Angular), Windows only.
//
//   node spike/tauri-smoke/run.mjs [--variants a-react,...] [--skip-build] [--skip-compare]
//
// 1. builds the variant pages (spike/visual/build-variants.mjs, tarball consumers) unless --skip-build;
// 2. stages them into spike/tauri-smoke/frontend/<variant> (git-ignored) and compiles the Tauri host
//    (`cargo build --locked --features custom-protocol`), which embeds them: no network, no remote code;
// 3. for each variant starts the host with the WebView2 DevTools port on loopback, connects Playwright to
//    it over CDP (trusted keyboard input, the real WebView2 engine) and checks:
//      Dialog: Enter on the trigger opens it, focus enters (first element), Esc closes it, focus returns
//              to the trigger;
//      Input:  focus, typing "hello" reaches the element value;
//      Tooltip: Tab to the trigger shows the tooltip.
// 4. compares the four visual states with the Linux baseline (spike/visual/__screenshots__) and REPORTS the
//    pixel divergence; it is evidence for the author, not a gate (fonts and rasterizer differ by OS).
// Exit status: 0 only if every behavior check of every variant passed.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');
const distDir = join(repoRoot, 'spike', 'visual', '.build', 'dist');
const baselineDir = join(repoRoot, 'spike', 'visual', '__screenshots__');
const frontendDir = join(here, 'frontend');
const resultsDir = join(here, '.results');
const exe = join(here, 'target', 'debug', 'badgerds-tauri-smoke.exe');
const ALL = ['a-react', 'a-angular', 'b-react', 'b-angular'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
  });
}

function sh(label, command, args, cwd) {
  console.log(`\n--- ${label}: ${command} ${args.join(' ')}`);
  const r = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${label} failed (status ${r.status ?? r.error?.message})`);
}

function capture(command, args, cwd) {
  const r = spawnSync(command, args, { cwd, encoding: 'utf8' });
  return `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
}

// ---- in-page helpers (evaluated inside the WebView2 page) -----------------------------------------

const PAGE_HELPERS = `
(() => {
  const deepAll = (sel, root = document) => {
    const out = [...root.querySelectorAll(sel)];
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) out.push(...deepAll(sel, el.shadowRoot));
    return out;
  };
  const shown = (sel) => deepAll(sel).some((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
  const activeId = () => {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return (a && a.id) || null;
  };
  const focusIn = (sel) =>
    deepAll(sel).some((el) => {
      let n = document.activeElement;
      while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement;
      for (; n; n = n.assignedSlot || n.parentNode || n.host) if (n === el) return true;
      return false;
    });
  window.__smoke = { deepAll, shown, activeId, focusIn };
})();
`;

async function mountFixture(page, mode, fixture) {
  await page.evaluate(
    async ({ mode, fixture }) => {
      if (window.__smokeUnmount) await window.__smokeUnmount();
      const container = document.createElement('div');
      container.id = 'smoke-root';
      container.style.cssText = 'position:fixed;inset:0;padding:24px;box-sizing:border-box;background:#1f1f1f';
      document.body.append(container);
      const mounted = await window.__badger.mount({ mode, fixture }, container);
      // let the framework finish its first render and the browser paint before any key is sent
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      window.__smokeUnmount = async () => {
        await mounted.unmount();
        container.remove();
      };
    },
    { mode, fixture },
  );
}

const focusId = (page, id) => page.evaluate((i) => document.getElementById(i).focus(), id);
const activeId = (page) => page.evaluate(() => window.__smoke.activeId());
const poll = (page, selector, wanted) =>
  page.waitForFunction(({ selector, wanted }) => window.__smoke.shown(selector) === wanted, { selector, wanted }, { timeout: 5000 });

/** Thrown only when a VALID boolean read differs from the asserted state. */
class StateMismatch extends Error {}
/** Thrown when the read is not a boolean (undefined, null, object...): the state is unknown, never a mismatch. */
class BadRead extends Error {}

/** Type of a value for diagnostics; the value itself is never serialized (BigInt and cycles would throw). */
function describeType(v) {
  try {
    if (v === null) return 'null';
    if (typeof v === 'object') return 'object ' + (v.constructor?.name ?? '(no constructor)');
    return typeof v;
  } catch {
    return 'unreadable value';
  }
}

/** Runs `capture`, then `recheck`; the state is asserted AFTER the (slow) capture, immediately before the next key. */
async function captureThenRecheck(capture, recheck) {
  await capture();
  await recheck();
}

/** Core of the immediate assertion: `read` resolves the visibility now; errors from it propagate unchanged. */
async function assertShown(read, wanted, label) {
  const now = await read();
  if (typeof now !== 'boolean') throw new BadRead(label + ': the read returned ' + describeType(now) + ', not a boolean');
  if (now !== wanted) throw new StateMismatch(label + ': expected ' + (wanted ? 'visible' : 'hidden') + ' now, found ' + (now ? 'visible' : 'hidden'));
}

/** Immediate (no waiting) assertion on the state right now; a poll could hide a state that was already true. */
const expectNow = (page, selector, wanted, label) => assertShown(() => page.evaluate((sel) => window.__smoke.shown(sel), selector), wanted, label);

/** In-memory unit checks of assertShown: each of the four reads must give exactly the expected outcome. */
async function unitCheckAssert() {
  const outcome = async (read, wanted) => {
    try {
      await assertShown(read, wanted, 'unit');
      return 'passed';
    } catch (e) {
      return e instanceof StateMismatch ? 'mismatch' : e instanceof BadRead ? 'badread' : 'error:' + e.message;
    }
  };
  const sentinel = new Error('cdp');
  // the error thrown by the read must reach the caller as the very same object
  const outcomeIdentity = async (make, expected = sentinel) => {
    const thrown = typeof make === 'function' ? make() : make;
    try {
      await assertShown(async () => {
        throw thrown;
      }, false, 'unit');
      return 'passed';
    } catch (e) {
      return e === expected ? 'same' : 'different';
    }
  };
  const recheckOutcome = async (capture, state) => {
    try {
      await captureThenRecheck(capture, () => assertShown(async () => state.open, true, 'unit'));
      return 'passed';
    } catch (e) {
      return e instanceof StateMismatch ? 'mismatch' : 'error:' + e.message;
    }
  };
  const closedDuringCapture = () => {
    const state = { open: true };
    return recheckOutcome(async () => { state.open = false; }, state);
  };
  const openAfterCapture = () => recheckOutcome(async () => {}, { open: true });
  const cases = [
    ['true read, wanted hidden', await outcome(async () => true, false), 'mismatch'],
    ['true read, wanted visible', await outcome(async () => true, true), 'passed'],
    ['false read, wanted hidden', await outcome(async () => false, false), 'passed'],
    ['false read, wanted visible', await outcome(async () => false, true), 'mismatch'],
    ['undefined read', await outcome(async () => undefined, false), 'badread'],
    ['BigInt read', await outcome(async () => 1n, false), 'badread'],
    ['circular object read', await outcome(async () => { const o = {}; o.self = o; return o; }, false), 'badread'],
    ['CDP error (same object, by identity)', await outcomeIdentity(sentinel), 'same'],
    ['CDP error replaced by a new Error with the same message', await outcomeIdentity(() => new Error('cdp'), sentinel), 'different'],
    ['dialog closing during the capture fails the recheck', await closedDuringCapture(), 'mismatch'],
    ['dialog still open after the capture passes the recheck', await openAfterCapture(), 'passed'],
  ];
  const bad = cases.filter(([, got, want]) => got !== want).map(([n, got, want]) => n + ': got ' + got + ', want ' + want);
  if (bad.length) throw new Error('assertShown unit checks failed: ' + bad.join('; '));
}

/** Negative self-check on the page: the injected tooltip (by id) is really visible and expectNow(hidden) gives a StateMismatch. */
async function selfCheck(page) {
  await unitCheckAssert();
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'smoke-selfcheck';
    d.setAttribute('role', 'tooltip');
    d.textContent = 'x';
    document.body.append(d);
  });
  try {
    // the injected element must really be visible, measured independently of expectNow
    const visible = await page.evaluate(() => {
      const el = document.getElementById('smoke-selfcheck');
      return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    });
    if (visible !== true) throw new Error('self-check: the injected tooltip is not visible, the check would prove nothing');
    let outcome = 'passed';
    try {
      await expectNow(page, '#smoke-selfcheck', false, 'self-check');
    } catch (e) {
      outcome = e instanceof StateMismatch ? 'mismatch' : 'other: ' + String(e?.message ?? e).split('\n')[0];
    }
    if (outcome !== 'mismatch') throw new Error('self-check: expected a StateMismatch on the visible injected tooltip, got ' + outcome);
  } finally {
    await page.evaluate(() => document.getElementById('smoke-selfcheck')?.remove());
  }
}

/** Waits for fonts and two animation frames so the state read next is the painted one. */
const paint = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(() => r()));
  });

async function shot(page, variant, state) {
  const dir = join(resultsDir, variant);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${state}.png`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(() => r()));
  });
  await page.locator('#smoke-root').screenshot({ path: file, scale: 'css', animations: 'disabled', caret: 'hide' });
  return file;
}

// ---- DevTools port: bind and shutdown ----------------------------------------------------------

/** Local addresses of every LISTENING socket on `port`, IPv4 and IPv6 (netstat -p TCP and -p TCPv6). */
function listeners(port) {
  const found = [];
  for (const family of ['TCP', 'TCPv6']) {
    const r = spawnSync('netstat', ['-ano', '-p', family], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('netstat -p ' + family + ' failed (status ' + r.status + ')');
    for (const line of r.stdout.split(/\r?\n/)) {
      const c = line.trim().split(/\s+/);
      if (c[0] === 'TCP' && c[3] === 'LISTENING' && c[1].endsWith(':' + port)) found.push(c[1]);
    }
  }
  return found;
}

const isLoopback = (addr) => addr.startsWith('127.0.0.1:') || addr.startsWith('[::1]:');

/** Bind check: at least one listener and every listener, in both families, on loopback. */
function listenBind(port) {
  const lines = listeners(port);
  return { ok: lines.length > 0 && lines.every(isLoopback), lines };
}

/** 'open' | 'refused' (ECONNREFUSED exactly) | 'error:<code>' | 'timeout', on 127.0.0.1, with its own timeout. */
function probe(port, ms = 2000) {
  return new Promise((res) => {
    const sock = connect({ host: '127.0.0.1', port });
    const done = (v) => {
      sock.destroy();
      res(v);
    };
    sock.setTimeout(ms, () => done('timeout'));
    sock.once('connect', () => done('open'));
    sock.once('error', (e) => done(e.code === 'ECONNREFUSED' ? 'refused' : 'error:' + (e.code ?? e.message)));
  });
}

/** Kills the host process tree, checks taskkill, then requires the port released: refused and no listener. */
async function shutdown(child, port) {
  const problems = [];
  if (child.pid && child.exitCode === null) {
    const r = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { encoding: 'utf8' });
    if (r.status !== 0) problems.push('taskkill status ' + r.status + ': ' + (r.stdout + r.stderr).trim().split('\n')[0]);
  }
  const deadline = Date.now() + 15000;
  let state = await probe(port);
  let left = listeners(port);
  while ((state === 'open' || left.length > 0) && Date.now() < deadline) {
    await sleep(250);
    state = await probe(port);
    left = listeners(port);
  }
  if (state !== 'refused') problems.push('probe of 127.0.0.1:' + port + ' after taskkill: ' + state + ' (ECONNREFUSED required)');
  if (left.length > 0) problems.push('listeners still on the port after taskkill: ' + left.join(', '));
  return problems;
}

// ---- one variant ----------------------------------------------------------------------------------

async function runVariant(variant) {
  const mode = variant.endsWith('angular') ? 'angular-reactive' : 'react-uncontrolled';
  const checks = [];
  const shots = {};
  const check = async (name, fn) => {
    try {
      const detail = await fn();
      checks.push({ name, pass: true, ...(detail ? { detail } : {}) });
      return true;
    } catch (e) {
      checks.push({ name, pass: false, error: String(e?.message ?? e).split('\n')[0] });
      return false;
    }
  };

  const port = await freePort();
  const child = spawn(exe, [variant], {
    cwd: here,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
  });
  let hostLog = '';
  child.stdout.on('data', (d) => (hostLog += d));
  child.stderr.on('data', (d) => (hostLog += d));
  let browser;
  let runtime = null;
  try {
    const deadline = Date.now() + 30000;
    let version = null;
    while (Date.now() < deadline && child.exitCode === null) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (res.ok) {
          version = await res.json();
          break;
        }
      } catch {
        /* not up yet */
      }
      await sleep(250);
    }
    if (!version) throw new Error(`WebView2 DevTools port did not come up (host exit ${child.exitCode}); host log: ${hostLog.slice(0, 400)}`);
    runtime = version.Browser;
    const bind = listenBind(port);
    checks.push({ name: 'devtools port listens on loopback only', pass: bind.ok, detail: bind.lines.join(', ') || 'no LISTENING socket found' });
    if (!bind.ok) throw new Error('debugging port is not loopback-only: ' + (bind.lines.join(', ') || 'no LISTENING socket found') + '; CDP not attached');

    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const context = browser.contexts()[0];
    let page = context.pages().find((p) => p.url().includes(`/${variant}/`));
    for (let i = 0; !page && i < 40; i++) {
      await sleep(250);
      page = context.pages().find((p) => p.url().includes(`/${variant}/`));
    }
    if (!page) throw new Error('the variant page did not open in the WebView2 window');
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.waitForFunction(() => Boolean(window.__badger), null, { timeout: 15000 });
    await page.evaluate(PAGE_HELPERS);
    await page.bringToFront();
    // A page attached over CDP gets no focus emulation of its own: if another window is in the foreground the
    // page loses OS focus and key events may be dropped. Emulate focus (the engine, events and layout are the real
    // WebView2 ones) and require document.hasFocus() before any key is sent.
    await (await context.newCDPSession(page)).send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.waitForFunction(() => document.hasFocus(), null, { timeout: 5000 });
    await check('self-check: the hidden-state assertion fails on a visible tooltip', () => selfCheck(page));
    const pageInfo = await page.evaluate(() => ({ url: location.href, ua: navigator.userAgent, dpr: window.devicePixelRatio, w: innerWidth, h: innerHeight }));

    // Dialog: open, focus enters, Esc closes, focus returns to the trigger
    await mountFixture(page, mode, 'dialog');
    await check('dialog: closed before open', async () => {
      if (await page.evaluate(() => window.__smoke.shown('[role="dialog"], dialog[open]'))) throw new Error('dialog visible before open');
    });
    await focusId(page, 'dialog-trigger');
    await page.keyboard.press('Enter');
    const dialogOpened = await check('dialog: Enter on the trigger opens it', () => poll(page, '[role="dialog"], dialog[open]', true));
    const dialogFocus = await check('dialog: focus is inside the dialog', async () => {
      if (!(await page.evaluate(() => window.__smoke.focusIn('[role="dialog"], dialog[open]')))) throw new Error('focus is not inside the dialog');
    });
    const dialogFirst = await check('dialog: focus enters (first element)', async () => {
      const id = await activeId(page);
      if (id !== 'dialog-first') throw new Error(`active element is ${id}`);
    });
    const dialogGate = async () => {
      await expectNow(page, '[role="dialog"], dialog[open]', true, 'dialog before Esc');
      if (!(await page.evaluate(() => window.__smoke.focusIn('[role="dialog"], dialog[open]')))) throw new Error('focus is not inside the dialog before Esc');
    };
    const dialogStill = await check('dialog: still open with focus inside before the capture', dialogGate);
    // the capture waits for fonts and frames: re-assert after it, right before Esc; on failure the key is NOT sent
    let escReady = false;
    await check('dialog: still open with focus inside after the capture, right before Esc', async () => {
      await captureThenRecheck(async () => {
        if (dialogOpened && dialogFocus && dialogFirst && dialogStill) shots['dialog-open'] = await shot(page, variant, 'dialog-open');
      }, dialogGate);
      escReady = true;
    });
    if (escReady) await page.keyboard.press('Escape');
    await check('dialog: Esc closes it', () => poll(page, '[role="dialog"], dialog[open]', false));
    await check('dialog: focus returns to the trigger', async () => {
      const id = await activeId(page);
      if (id !== 'dialog-trigger') throw new Error(`active element is ${id}`);
    });

    // Input: focus, typing, invalid state
    await mountFixture(page, mode, 'form');
    await focusId(page, 'field');
    await paint(page);
    const inputFocused = await check('input: focus is on the field before the focused capture', async () => {
      if (!(await page.evaluate(() => window.__smoke.focusIn('#field')))) throw new Error('focus is not on #field');
    });
    if (inputFocused) shots['input-focused'] = await shot(page, variant, 'input-focused');
    await check('input: receives text', async () => {
      await page.keyboard.type('hello');
      const value = await page.evaluate(() => document.getElementById('field').value);
      if (value !== 'hello') throw new Error('value is ' + JSON.stringify(value));
    });
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.evaluate(() => document.getElementById('field').blur());
    await paint(page);
    const inputInvalid = await check('input: invalid state before the invalid capture (empty, touched, invalid, focus left)', async () => {
      const st = await page.evaluate(() => {
        const el = document.getElementById('field');
        return { value: el.value, touched: el.touched, valid: el.validity?.valid, focused: window.__smoke.focusIn('#field') };
      });
      if (st.value !== '') throw new Error('value is ' + JSON.stringify(st.value) + ', not empty');
      if (st.touched !== true) throw new Error('field is not touched');
      if (st.valid !== false) throw new Error('required empty field reports valid=' + st.valid);
      if (st.focused) throw new Error('focus is still on the field');
    });
    if (inputInvalid) shots['input-invalid'] = await shot(page, variant, 'input-invalid');

    // Tooltip: keyboard focus
    await mountFixture(page, mode, 'tooltip');
    await focusId(page, 'tooltip-before');
    const tipHidden = await check('tooltip: hidden before Tab (focus on the previous button)', async () => {
      await expectNow(page, '[role="tooltip"]', false, 'tooltip before Tab');
      const id = await activeId(page);
      if (id !== 'tooltip-before') throw new Error(`active element is ${id}`);
    });
    await page.keyboard.press('Tab');
    const tipShown = await check('tooltip: appears on keyboard focus', async () => {
      await poll(page, '[role="tooltip"]', true);
      const id = await activeId(page);
      if (id !== 'tooltip-trigger') throw new Error(`active element is ${id}`);
    });
    if (tipHidden && tipShown) shots['tooltip-visible'] = await shot(page, variant, 'tooltip-visible');

    if (errors.length) checks.push({ name: 'page: no uncaught error', pass: false, error: errors[0] });
    else checks.push({ name: 'page: no uncaught error', pass: true });
    return { variant, runtime, pageInfo, checks, shots };
  } catch (e) {
    checks.push({ name: 'setup', pass: false, error: String(e?.message ?? e).split('\n')[0] });
    return { variant, runtime, checks, shots };
  } finally {
    try {
      await browser?.close();
    } catch {
      /* the host is killed below */
    }
    const problems = await shutdown(child, port);
    checks.push({ name: 'shutdown: host killed and debugging port released', pass: problems.length === 0, ...(problems.length ? { error: problems.join('; ') } : {}) });
  }
}

// ---- pixel comparison with the Linux baseline, done by a headless Chromium canvas -----------------

async function compareWithBaseline(results) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const r of results) {
      r.divergence = {};
      for (const [state, file] of Object.entries(r.shots)) {
        const baseline = join(baselineDir, r.variant, `${state}-chromium-linux.png`);
        if (!existsSync(baseline) || !existsSync(file)) {
          r.divergence[state] = { error: 'missing image' };
          continue;
        }
        const a = readFileSync(baseline).toString('base64');
        const b = readFileSync(file).toString('base64');
        r.divergence[state] = await page.evaluate(
          async ({ a, b }) => {
            const load = (b64) =>
              new Promise((res, rej) => {
                const img = new Image();
                img.onload = () => res(img);
                img.onerror = () => rej(new Error('decode failed'));
                img.src = `data:image/png;base64,${b64}`;
              });
            const [ia, ib] = await Promise.all([load(a), load(b)]);
            const sizes = { baseline: `${ia.width}x${ia.height}`, webview2: `${ib.width}x${ib.height}` };
            if (ia.width !== ib.width || ia.height !== ib.height) return { sizes, sizeMismatch: true };
            const px = (img) => {
              const c = document.createElement('canvas');
              c.width = img.width;
              c.height = img.height;
              const g = c.getContext('2d');
              g.drawImage(img, 0, 0);
              return g.getImageData(0, 0, img.width, img.height).data;
            };
            const da = px(ia);
            const db = px(ib);
            let differing = 0;
            for (let i = 0; i < da.length; i += 4) {
              if (Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])) > 16) differing++;
            }
            return { sizes, differingPixels: differing, ratio: Number((differing / (da.length / 4)).toFixed(4)) };
          },
          { a, b },
        );
      }
    }
  } finally {
    await browser.close();
  }
}

// ---- main -----------------------------------------------------------------------------------------

async function main() {
  if (process.platform !== 'win32') throw new Error('the WebView2 smoke runs on Windows only');
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--variants');
  const variants = at >= 0 ? argv[at + 1].split(',') : ALL;
  for (const v of variants) if (!ALL.includes(v)) throw new Error(`unknown variant ${v}`);

  if (!argv.includes('--skip-build')) sh('build variants', process.execPath, [join(repoRoot, 'spike', 'visual', 'build-variants.mjs'), '--variants', variants.join(',')], repoRoot);
  rmSync(frontendDir, { recursive: true, force: true });
  mkdirSync(frontendDir, { recursive: true });
  for (const v of variants) {
    if (!existsSync(join(distDir, v, 'main.js'))) throw new Error(`variant ${v} is not built in ${distDir}`);
    cpSync(join(distDir, v), join(frontendDir, v), { recursive: true });
  }
  sh('compile the Tauri host', 'cargo', ['build', '--locked', '--features', 'custom-protocol'], here);
  rmSync(resultsDir, { recursive: true, force: true });
  mkdirSync(resultsDir, { recursive: true });

  const results = [];
  for (const v of variants) {
    console.log(`\n=== WebView2 smoke: ${v}`);
    const r = await runVariant(v);
    for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.error ? `  -> ${c.error}` : ''}`);
    results.push(r);
  }
  if (!argv.includes('--skip-compare')) await compareWithBaseline(results);

  const meta = {
    date: new Date().toISOString(),
    rustc: capture('rustc', ['--version']),
    tauri: (readFileSync(join(here, 'Cargo.lock'), 'utf8').match(/name = "tauri"\nversion = "([^"]+)"/) ?? [])[1],
    webview2: results.find((r) => r.runtime)?.runtime ?? null,
  };
  writeFileSync(join(resultsDir, 'results.json'), `${JSON.stringify({ meta, results }, null, 2)}\n`);
  console.log(`\n${JSON.stringify(meta)}`);
  for (const r of results) {
    console.log(`${r.variant}: ${r.checks.every((c) => c.pass) ? 'PASS' : 'FAIL'} (${r.checks.filter((c) => c.pass).length}/${r.checks.length})`);
    for (const [state, d] of Object.entries(r.divergence ?? {})) console.log(`  baseline ${state}: ${JSON.stringify(d)}`);
  }
  return results.every((r) => r.checks.every((c) => c.pass)) ? 0 : 1;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.error(e);
    process.exitCode = 1;
  },
);
