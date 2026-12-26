// Testes da regra de decisao pre-registrada no ADR-0001 (secao "Regras pre-registradas").
import { describe, expect, it } from 'vitest';
import { MODES, RUNS, SCENARIO_IDS, decide, isEligible, variationOf } from './decide.mjs';

const passAll = () => Object.fromEntries(MODES.map((m) => [m, Object.fromEntries(SCENARIO_IDS.map((s) => [s, true]))]));

const runs = (median, spread = 0) => {
  // RUNS valores com mediana `median` e amplitude `spread` (min = median - spread/2, max = median + spread/2).
  const half = spread / 2;
  return [median - half, median, median, median, median + half].slice(0, RUNS);
};

/**
 * @param {Record<string, [number, number, number, number?]>} eps
 *   por entry point: [bytes medianos, linhas, arquivos, amplitude dos bytes]
 */
const approach = (eps, overrides = {}) => ({
  scenarios: passAll(),
  manual: { webview2Smoke: true, screenReaderDialog: true },
  entryPoints: Object.fromEntries(
    Object.entries(eps).map(([name, [bytes, lines, files, spread = 0]]) => [
      name,
      { compressedBytes: runs(bytes, spread), lines, files },
    ]),
  ),
  ...overrides,
});

describe('constants', () => {
  it('pins N = 5 runs, nine scenarios and four modes', () => {
    expect(RUNS).toBe(5);
    expect(SCENARIO_IDS).toEqual([
      'value',
      'validation',
      'submit',
      'reset',
      'disabled',
      'touched',
      'dialog-focus',
      'dialog-return-focus',
      'tooltip-keyboard',
    ]);
    expect(MODES).toEqual(['react-controlled', 'react-uncontrolled', 'angular-reactive', 'angular-template']);
  });
});

describe('variation', () => {
  it('is (max - min) / median, dimensionless', () => {
    expect(variationOf([90, 95, 100, 105, 110])).toBeCloseTo(0.2);
    expect(variationOf([100, 100, 100, 100, 100])).toBe(0);
  });

  it('rejects a run count different from N', () => {
    expect(() => variationOf([1, 2, 3])).toThrow(/5 runs/);
  });
});

describe('eligibility', () => {
  it('fails when any automatic scenario fails or is missing', () => {
    const a = approach({ react: [100, 10, 1] });
    expect(isEligible(a)).toBe(true);
    const failed = passAll();
    failed['angular-template'].reset = false;
    expect(isEligible({ ...a, scenarios: failed })).toBe(false);
    const missing = passAll();
    delete missing['react-uncontrolled'].touched;
    expect(isEligible({ ...a, scenarios: missing })).toBe(false);
  });

  it('fails when the manual WebView2 smoke or the screen reader pass fails', () => {
    const a = approach({ react: [100, 10, 1] });
    expect(isEligible({ ...a, manual: { webview2Smoke: false, screenReaderDialog: true } })).toBe(false);
    expect(isEligible({ ...a, manual: { webview2Smoke: true, screenReaderDialog: false } })).toBe(false);
  });

  it('applies the required runtimes list; an absent smoke result counts as a failure', () => {
    const a = approach({ react: [100, 10, 1] });
    const ok = { webview2Smoke: true, screenReaderDialog: true };
    expect(isEligible({ ...a, manual: { ...ok, extraRuntimes: { wkwebview: false } } }, ['wkwebview'])).toBe(false);
    expect(isEligible({ ...a, manual: ok }, ['wkwebview'])).toBe(false);
    expect(isEligible({ ...a, manual: { ...ok, extraRuntimes: { wkwebview: true } } }, ['wkwebview'])).toBe(true);
    // runtime fora da lista exigida nao conta
    expect(isEligible({ ...a, manual: { ...ok, extraRuntimes: { webkitgtk: false } } }, [])).toBe(true);
  });
});

describe('decide outcomes', () => {
  it('única elegível vence', () => {
    const a = approach({ react: [100, 10, 2] });
    const b = approach({ react: [50, 5, 1] }, { manual: { webview2Smoke: false, screenReaderDialog: true } });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'winner', approach: 'A', reason: 'only-eligible' });
  });

  it('A omitindo o smoke de um runtime exigido fica inelegível, mesmo com B registrando sucesso', () => {
    const ok = { webview2Smoke: true, screenReaderDialog: true };
    const a = approach({ react: [50, 5, 1] }, { manual: ok });
    const b = approach({ react: [100, 10, 2] }, { manual: { ...ok, extraRuntimes: { wkwebview: true } } });
    expect(decide({ A: a, B: b, requiredRuntimes: ['wkwebview'] })).toMatchObject({
      outcome: 'winner',
      approach: 'B',
      reason: 'only-eligible',
    });
  });

  it('variante inelegível sem medições não impede a única elegível de vencer', () => {
    const full = approach({ react: [100, 10, 2], angular: [100, 10, 2] });
    const failedBeforeBundle = { scenarios: {}, manual: { webview2Smoke: false, screenReaderDialog: false }, entryPoints: {} };
    const noMeasures = { scenarios: {}, manual: {} };
    expect(decide({ A: full, B: failedBeforeBundle })).toMatchObject({ outcome: 'winner', approach: 'A', reason: 'only-eligible' });
    const r = decide({ A: noMeasures, B: full });
    expect(r).toMatchObject({ outcome: 'winner', approach: 'B', reason: 'only-eligible' });
    if (!('table' in r)) throw new Error('expected a table');
    expect(r.table.A).toEqual({ eligible: false, weight: null, lines: null, files: null });
    expect(decide({ A: noMeasures, B: failedBeforeBundle })).toMatchObject({ outcome: 'author', reason: 'none-eligible' });
  });

  it('variante elegível continua com validação completa', () => {
    const full = approach({ react: [100, 10, 2] });
    const eligibleNoMeasures = { ...approach({ react: [1, 1, 1] }), entryPoints: {} };
    expect(() => decide({ A: full, B: eligibleNoMeasures })).toThrow(/entry points/);
    const shortRuns = approach({ react: [100, 10, 2] });
    shortRuns.entryPoints.react.compressedBytes = [1, 2];
    expect(() => decide({ A: full, B: shortRuns })).toThrow(/5 runs/);
  });

  it('nenhuma elegível vai ao autor', () => {
    const failed = passAll();
    failed['react-controlled'].value = false;
    const a = approach({ react: [100, 10, 2] }, { scenarios: failed });
    const b = approach({ react: [100, 10, 2] }, { manual: { webview2Smoke: false, screenReaderDialog: true } });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'author', reason: 'none-eligible' });
  });

  it('menor adaptação vence com peso dentro da variação', () => {
    // variação agregada = 10/100 = 0,1; B pesa 5% a mais e adapta menos
    const a = approach({ react: [100, 100, 4, 10], angular: [100, 100, 4] });
    const b = approach({ react: [105, 60, 3], angular: [105, 60, 3] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'winner', approach: 'B', reason: 'lower-adaptation' });
  });

  it('menor adaptação com peso pior além da variação vai ao autor', () => {
    const a = approach({ react: [100, 100, 4, 10], angular: [100, 100, 4] });
    const b = approach({ react: [120, 60, 3], angular: [120, 60, 3] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'author', reason: 'lighter-adaptation-heavier-weight' });
  });

  it('com variação zero, qualquer diferença de peso conta como pior', () => {
    const a = approach({ react: [100, 100, 4] });
    const b = approach({ react: [101, 60, 3] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'author', reason: 'lighter-adaptation-heavier-weight' });
  });

  it('empate dentro da variação vai ao autor', () => {
    const a = approach({ react: [100, 80, 3, 10] });
    const b = approach({ react: [104, 80, 3] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'author', reason: 'tie-within-variation' });
  });

  it('empate de adaptação com peso diferente além da variação vai ao autor', () => {
    const a = approach({ react: [100, 80, 3] });
    const b = approach({ react: [150, 80, 3] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'author', reason: 'adaptation-tie' });
  });

  it('linhas decidem antes de arquivos; arquivos desempatam', () => {
    const a = approach({ react: [100, 80, 5] });
    const b = approach({ react: [100, 80, 3] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'winner', approach: 'B' });
  });

  it('indicadores de adaptação divergentes vão ao autor', () => {
    // A tem menos linhas, B tem menos arquivos
    const a = approach({ react: [100, 50, 6] });
    const b = approach({ react: [100, 80, 3] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'author', reason: 'adaptation-indicators-diverge' });
  });

  it('entry points divergentes vão ao autor', () => {
    // no agregado B adapta menos, mas no entry point angular A adapta menos
    const a = approach({ react: [100, 100, 4], angular: [100, 20, 2] });
    const b = approach({ react: [100, 30, 2], angular: [100, 40, 2] });
    expect(decide({ A: a, B: b })).toMatchObject({ outcome: 'author', reason: 'entry-points-diverge' });
  });

  it('C exige autorização explícita', () => {
    const a = approach({ react: [100, 10, 2] });
    const b = approach({ react: [100, 10, 2] });
    expect(decide({ A: a, B: b, requestC: true })).toEqual({ outcome: 'needs-author-authorization', approach: 'C' });
    expect(decide({ A: a, B: b, requestC: true, cAuthorized: false })).toEqual({
      outcome: 'needs-author-authorization',
      approach: 'C',
    });
    expect(decide({ A: a, B: b, requestC: true, cAuthorized: true })).toEqual({ outcome: 'author-chose-c', approach: 'C' });
  });

  it('carries the full table for the author', () => {
    const a = approach({ react: [100, 80, 3, 10] });
    const b = approach({ react: [104, 80, 3] });
    const r = decide({ A: a, B: b });
    if (!('table' in r)) throw new Error('expected a table');
    expect(r.table).toMatchObject({
      variation: 0.1,
      A: { eligible: true, weight: 100, lines: 80, files: 3 },
      B: { eligible: true, weight: 104, lines: 80, files: 3 },
    });
    expect(r.table.entryPoints.react).toMatchObject({ A: { weight: 100 }, B: { weight: 104 } });
  });

  it('treats an entry point named __proto__ as an ordinary key: only in B => invalid input', () => {
    const a = approach({ react: [100, 100, 4] });
    const b = approach({ react: [100, 50, 2] });
    // JSON.parse cria a chave propria __proto__ (um literal de objeto mudaria o prototipo)
    b.entryPoints = JSON.parse(
      '{"react":{"compressedBytes":[100,100,100,100,100],"lines":50,"files":2},' +
        '"__proto__":{"compressedBytes":[10,10,10,10,10],"lines":1,"files":1}}',
    );
    expect(Object.keys(b.entryPoints)).toEqual(['react', '__proto__']);
    expect(() => decide({ A: a, B: b })).toThrow(/entry points of A and B must be the same set/);
  });

  it('decides normally with entry points named constructor and toString in both', () => {
    /** @type {[number, number, number]} */
    const heavyAdapt = [100, 100, 4];
    /** @type {[number, number, number]} */
    const lightAdapt = [100, 60, 3];
    const a = approach(Object.fromEntries([['constructor', heavyAdapt], ['toString', heavyAdapt]]));
    const b = approach(Object.fromEntries([['constructor', lightAdapt], ['toString', lightAdapt]]));
    const r = decide({ A: a, B: b });
    expect(r).toMatchObject({ outcome: 'winner', approach: 'B', reason: 'lower-adaptation' });
    if (!('table' in r)) throw new Error('expected a table');
    expect(Object.keys(r.table.entryPoints).sort()).toEqual(['constructor', 'toString']);
    expect(r.table.entryPoints.toString).toMatchObject({ A: { weight: 100, lines: 100 }, B: { weight: 100, lines: 60 } });
    expect(r.table.A).toMatchObject({ weight: 200, lines: 200, files: 8 });
  });

  it('compares entry point sets element by element, not by joined names', () => {
    /** @type {[number, number, number]} */
    const m = [100, 80, 3];
    // um nome com separador nao pode se passar por dois nomes
    const a = approach(Object.fromEntries([['__proto__\nreact', [200, 160, 6]]]));
    const b = approach(Object.fromEntries([['__proto__', m], ['react', m]]));
    expect(() => decide({ A: a, B: b })).toThrow(/entry points of A and B must be the same set/);
    const c = approach(Object.fromEntries([['react,angular', [200, 160, 6]]]));
    const d = approach(Object.fromEntries([['react', m], ['angular', m]]));
    expect(() => decide({ A: c, B: d })).toThrow(/entry points of A and B must be the same set/);
  });

  it('rejects entry point sets that differ between A and B', () => {
    const a = approach({ react: [100, 80, 3] });
    const b = approach({ react: [100, 80, 3], angular: [1, 1, 1] });
    expect(() => decide({ A: a, B: b })).toThrow(/entry points/);
  });
});
