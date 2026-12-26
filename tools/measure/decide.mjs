// Regra de decisao da F0, pre-registrada no ADR-0001 (secao "Regras pre-registradas").
// Funcao pura: recebe os resultados medidos de A e B e devolve um desfecho discriminado.
// Qualquer mudanca nesta regra depois do commit de pre-registro invalida a medicao.

/** Number of independent runs of the same measurement (N). */
export const RUNS = 5;

/** @typedef {'value' | 'validation' | 'submit' | 'reset' | 'disabled' | 'touched' | 'dialog-focus' | 'dialog-return-focus' | 'tooltip-keyboard'} ScenarioId */
/** @typedef {'react-controlled' | 'react-uncontrolled' | 'angular-reactive' | 'angular-template'} Mode */

/** @type {ScenarioId[]} */
export const SCENARIO_IDS = [
  'value',
  'validation',
  'submit',
  'reset',
  'disabled',
  'touched',
  'dialog-focus',
  'dialog-return-focus',
  'tooltip-keyboard',
];

/** @type {Mode[]} */
export const MODES = ['react-controlled', 'react-uncontrolled', 'angular-reactive', 'angular-template'];

/**
 * @typedef {object} EntryPointMeasure
 * @property {number[]} compressedBytes RUNS independent measurements of the compressed bundle (Brotli q11).
 * @property {number} lines framework-specific lines after the contract is met.
 * @property {number} files framework-specific files after the contract is met.
 */

/**
 * @typedef {object} ApproachResult
 * @property {Record<string, Record<string, boolean>>} scenarios automatic results, scenarios[mode][scenarioId].
 * @property {{webview2Smoke?: boolean, screenReaderDialog?: boolean, extraRuntimes?: Record<string, boolean>}} manual
 *   manual evidence (Task 10): WebView2 smoke, screen reader pass on the Dialog, and the smoke result per extra
 *   runtime, keyed by runtime name.
 * @property {Record<string, EntryPointMeasure>} [entryPoints] keyed by consumer-facing entry point; same keys in A
 *   and B when both are eligible. Optional for an ineligible variant, which may fail before producing a bundle.
 */

/**
 * @typedef {object} DecideInput
 * @property {ApproachResult} A
 * @property {ApproachResult} B
 * @property {boolean} [requestC] someone asks for approach C (React first, Angular later).
 * @property {boolean} [cAuthorized] explicit author authorization to postpone Angular.
 * @property {string[]} [requiredRuntimes] extra runtimes in the support matrix; one list applied to A and B.
 */

/**
 * @typedef {'tie-within-variation' | 'lighter-adaptation-heavier-weight' | 'adaptation-indicators-diverge' | 'entry-points-diverge' | 'none-eligible' | 'adaptation-tie'} AuthorReason
 */

/**
 * @typedef {{outcome: 'winner', approach: 'A' | 'B', reason: 'only-eligible' | 'lower-adaptation', table: object}
 *   | {outcome: 'author', reason: AuthorReason, table: object}
 *   | {outcome: 'needs-author-authorization', approach: 'C'}
 *   | {outcome: 'author-chose-c', approach: 'C'}} Decision
 */

/**
 * Reads an own property only, so keys such as __proto__, constructor or toString are ordinary names.
 * @param {any} obj
 * @param {string} key
 */
function ownValue(obj, key) {
  return obj != null && Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function median(values) {
  const s = [...values].sort((x, y) => x - y);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function checkRuns(values) {
  if (!Array.isArray(values) || values.length !== RUNS) {
    throw new TypeError(`expected ${RUNS} runs per entry point, got ${Array.isArray(values) ? values.length : typeof values}`);
  }
  for (const v of values) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw new TypeError(`invalid byte count: ${v}`);
  }
}

function checkCount(v, what) {
  if (!Number.isInteger(v) || v < 0) throw new TypeError(`invalid ${what}: ${v}`);
}

/**
 * Variation of one entry point: (max - min) / median of its RUNS measurements. Dimensionless.
 * @param {number[]} values
 */
export function variationOf(values) {
  checkRuns(values);
  return (Math.max(...values) - Math.min(...values)) / median(values);
}

/**
 * Eligible only if every scenario passes in every mode, the WebView2 smoke and the screen reader pass succeed,
 * and the smoke of every required extra runtime succeeds. Missing results count as failures.
 * decide() applies the same requiredRuntimes list to A and to B.
 * @param {ApproachResult} r
 * @param {string[]} [requiredRuntimes] extra runtimes the author added to the support matrix (e.g. 'wkwebview').
 */
export function isEligible(r, requiredRuntimes = []) {
  const autoOk = MODES.every((m) => SCENARIO_IDS.every((s) => ownValue(ownValue(r.scenarios, m), s) === true));
  /** @type {ApproachResult['manual']} */
  const manual = r.manual ?? {};
  const extraOk = requiredRuntimes.every((rt) => ownValue(manual.extraRuntimes, rt) === true);
  return autoOk && manual.webview2Smoke === true && manual.screenReaderDialog === true && extraOk;
}

/**
 * Lower adaptation cost: lines first, files as tie-breaker. Returns 'A', 'B', 'tie' or 'diverge'
 * ('diverge' when lines and files point to different approaches).
 */
/** @returns {'A' | 'B' | 'tie' | 'diverge'} */
function adaptationWinner(a, b) {
  const byLines = a.lines === b.lines ? 'tie' : a.lines < b.lines ? 'A' : 'B';
  const byFiles = a.files === b.files ? 'tie' : a.files < b.files ? 'A' : 'B';
  if (byLines !== 'tie' && byFiles !== 'tie' && byLines !== byFiles) return 'diverge';
  return byLines !== 'tie' ? byLines : byFiles;
}

/** Relative excess of x over y: (x - y) / y. Worse beyond variation when > variation (any excess when variation = 0). */
function heavierBeyond(x, y, variation) {
  return (x - y) / y > variation;
}

/**
 * Applies the rule to one pair of {weight, lines, files}. Returns {winner} or {author: reason}.
 * @param {{weight: number, lines: number, files: number}} a
 * @param {{weight: number, lines: number, files: number}} b
 * @param {number} variation
 * @returns {{winner: 'A' | 'B', author?: undefined} | {author: AuthorReason, winner?: undefined}}
 */
function compare(a, b, variation) {
  const adapt = adaptationWinner(a, b);
  if (adapt === 'diverge') return { author: 'adaptation-indicators-diverge' };
  if (adapt === 'tie') {
    const lighter = Math.min(a.weight, b.weight);
    const heavier = Math.max(a.weight, b.weight);
    return heavierBeyond(heavier, lighter, variation) ? { author: 'adaptation-tie' } : { author: 'tie-within-variation' };
  }
  const [win, other] = adapt === 'A' ? [a, b] : [b, a];
  if (heavierBeyond(win.weight, other.weight, variation)) return { author: 'lighter-adaptation-heavier-weight' };
  return { winner: adapt };
}

/** @typedef {{weight: number, lines: number, files: number, variation: number}} Row */
/** @typedef {{rows: Record<string, Row>, weight: number, lines: number, files: number}} Measured */

/**
 * Validates and summarizes the measurements of one approach. Throws on invalid or missing data.
 * @param {ApproachResult} r
 * @returns {Measured}
 */
function measure(r) {
  const entryPoints = r.entryPoints ?? {};
  const names = Object.keys(entryPoints);
  if (names.length === 0) throw new TypeError('entry points must be a non-empty set of measured entry points');
  /** @type {Record<string, Row>} */
  const rows = Object.create(null);
  let weight = 0;
  let lines = 0;
  let files = 0;
  for (const name of names) {
    const ep = ownValue(entryPoints, name);
    checkCount(ep?.lines, 'lines');
    checkCount(ep?.files, 'files');
    const v = variationOf(ep.compressedBytes);
    rows[name] = { weight: median(ep.compressedBytes), lines: ep.lines, files: ep.files, variation: v };
    weight += rows[name].weight;
    lines += ep.lines;
    files += ep.files;
  }
  return { rows, weight, lines, files };
}

/**
 * @param {DecideInput} input
 * @returns {Decision}
 */
export function decide(input) {
  if (input.requestC) {
    return input.cAuthorized === true
      ? { outcome: 'author-chose-c', approach: 'C' }
      : { outcome: 'needs-author-authorization', approach: 'C' };
  }

  const required = input.requiredRuntimes ?? [];
  if (!Array.isArray(required) || !required.every((x) => typeof x === 'string' && x !== '')) {
    throw new TypeError('requiredRuntimes must be an array of runtime names');
  }

  /** @type {Record<'A' | 'B', {eligible: boolean, m: Measured | null}>} */
  const res = { A: { eligible: false, m: null }, B: { eligible: false, m: null } };
  for (const key of /** @type {const} */ (['A', 'B'])) {
    const r = input[key];
    const eligible = isEligible(r, required);
    let m = null;
    if (eligible) {
      m = measure(r); // eligible variant: full validation, errors propagate
    } else {
      try {
        m = measure(r); // ineligible variant: measurements are optional (it may fail before producing a bundle)
      } catch {
        m = null;
      }
    }
    res[key] = { eligible, m };
  }

  /** @type {Record<string, Partial<Record<'A' | 'B', Row>>>} */
  const perEntry = Object.create(null);
  let variation = 0;
  for (const key of /** @type {const} */ (['A', 'B'])) {
    const m = res[key].m;
    if (!m) continue;
    for (const [name, row] of Object.entries(m.rows)) {
      perEntry[name] = { ...(perEntry[name] ?? {}), [key]: row };
      variation = Math.max(variation, row.variation);
    }
  }
  /** @param {'A' | 'B'} key */
  const total = (key) => {
    const { eligible, m } = res[key];
    return m
      ? { eligible, weight: m.weight, lines: m.lines, files: m.files }
      : { eligible, weight: null, lines: null, files: null };
  };
  const table = { variation, A: total('A'), B: total('B'), entryPoints: perEntry };

  const eligible = /** @type {const} */ (['A', 'B']).filter((k) => res[k].eligible);
  if (eligible.length === 0) return { outcome: 'author', reason: 'none-eligible', table };
  if (eligible.length === 1) {
    return { outcome: 'winner', approach: eligible[0], reason: 'only-eligible', table };
  }

  const mA = /** @type {Measured} */ (res.A.m);
  const mB = /** @type {Measured} */ (res.B.m);
  const names = Object.keys(mA.rows).sort();
  const namesB = Object.keys(mB.rows).sort();
  // Element-wise on the sorted names: no delimiter can make one name equal to several.
  if (names.length !== namesB.length || names.some((n, i) => n !== namesB[i])) {
    throw new TypeError(`entry points of A and B must be the same set: [${names}] vs [${namesB}]`);
  }

  const aggregate = compare(mA, mB, variation);
  if (aggregate.winner === undefined) return { outcome: 'author', reason: aggregate.author, table };

  for (const name of names) {
    const local = compare(mA.rows[name], mB.rows[name], variation);
    if (local.winner !== aggregate.winner) return { outcome: 'author', reason: 'entry-points-diverge', table };
  }
  return { outcome: 'winner', approach: aggregate.winner, reason: 'lower-adaptation', table };
}
