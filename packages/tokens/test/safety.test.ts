// Keys that cannot be stored as own properties, the cost of the alias graph, and reading outside srcDir.
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { parseTokenJson } from '../scripts/json-duplicates.mjs';
import { assertProfile, assertProfileSet } from '../scripts/profile.mjs';
import { cleanup, fixtureSrc, readReal, realSrcDir, tempDir } from './fixtures';

afterAll(cleanup);

const rejection = (promise: Promise<unknown>): Promise<Error | undefined> =>
  promise.then(
    () => undefined,
    (error: unknown) => error as Error,
  );
const outDir = () => join(tempDir(), 'dist');
const color = '{"colorSpace":"srgb","components":[1,1,1]}';

describe('keys that cannot be stored as own properties are rejected before the merge', () => {
  it.each(['__proto__', 'constructor', 'prototype'])('a token or group named %s in a source file is rejected naming the file and the key path', async (key) => {
    const src = fixtureSrc({ semantic: `{"grp":{"$type":"color","${key}":{"$value":${color}}}}` });
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir }));
    expect(error?.message).toContain('semantic.json');
    expect(error?.message).toContain(`"${key}"`);
    expect(error?.message).toContain('grp');
    expect(existsSync(dir)).toBe(false);
  });

  it('the key is also rejected inside a value (object keys anywhere in the file)', () => {
    expect(() => parseTokenJson(`{"a":{"$type":"color","$value":{"__proto__":1,"colorSpace":"srgb"}}}`, 'primitive.json')).toThrow(/primitive\.json: unsafe key "__proto__" at "a\.\$value"/);
  });

  it('the profile rejects such a name too, as an own property', () => {
    const document = JSON.parse(`{"g":{"__proto__":{"$type":"color","$value":${color}}}}`);
    expect(() => assertProfile(document, 'x.json')).toThrow(/x\.json: profile violation at token "g\.__proto__": the name is not allowed/);
  });

  it('a token named like an inherited property (toString) is not silently dropped: the build fails closed, naming it', async () => {
    // Style Dictionary cannot keep such a name; the formatter notices and the build stops instead of publishing a file without it
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), toString: { $type: 'color', $value: '{color.white}' } } });
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir }));
    expect(error?.message).toContain('toString');
    expect(existsSync(dir)).toBe(false);
  });
});
describe('the alias graph is walked once per token', () => {
  it('a 40-level diamond is visited once per token (counter, not wall time)', () => {
    const doc: Record<string, unknown> = {};
    const stops = (level: number) => [
      { color: `{n${level}a}`, position: 0 },
      { color: `{n${level}b}`, position: 1 },
    ];
    for (let level = 1; level <= 40; level += 1) {
      for (const side of ['a', 'b']) doc[`n${level}${side}`] = { $type: 'gradient', $value: level === 40 ? [{ color: '{leaf}', position: 0 }] : stops(level + 1) };
    }
    doc.leaf = { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0] } };
    doc.top = { $type: 'gradient', $value: stops(1) };
    const stats = { visits: 0, edges: 0 };
    assertProfileSet([{ label: 'diamond.json', document: doc }], { stats });
    const tokens = Object.keys(doc).length;
    expect(stats.visits).toBe(tokens);
    expect(stats.edges).toBeLessThanOrEqual(tokens * 2);
  });

  it('a diamond that ends in an $extensions token is still rejected at the top alias', () => {
    const doc = {
      leaf: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0] }, $extensions: { 'com.example.tool': 1 } },
      mid: { $type: 'gradient', $value: [{ color: '{leaf}', position: 0 }] },
      top: { $type: 'gradient', $value: [{ color: '{mid}', position: 0 }, { color: '{mid}', position: 1 }] },
    };
    expect(() => assertProfileSet([{ label: 'd.json', document: doc }])).toThrow(/token "top": aliases "mid", which resolves to "leaf", which has non-empty \$extensions|token "mid": aliases "leaf"/);
  });
});

describe('reading outside srcDir', () => {
  it('a non-existent srcDir is rejected and nothing is written', async () => {
    const missing = join(tempDir(), 'does-not-exist');
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: missing, outDir: dir }));
    expect(error?.message).toMatch(/srcDir .* does not exist or is not a directory/);
    expect(existsSync(dir)).toBe(false);
  });

  it('a srcDir that is a file is rejected', async () => {
    const file = join(tempDir(), 'file.json');
    writeFileSync(file, '{}');
    const error = await rejection(buildTokens({ srcDir: file, outDir: outDir() }));
    expect(error?.message).toMatch(/does not exist or is not a directory/);
  });

  it('a theme file name that climbs out of srcDir with ".." is rejected even when the file exists', async () => {
    const src = fixtureSrc();
    // the parent of the fixture directory holds a valid semantic file: it must not be read
    writeFileSync(join(src, '..', 'outside.json'), JSON.stringify(readReal('semantic')));
    const dir = outDir();
    const error = await rejection(
      buildTokens({
        srcDir: src,
        outDir: dir,
        themes: [{ name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: '../outside.json', component: 'component.json' } }],
      }),
    );
    expect(error?.message).toContain('"../outside.json"');
    expect(error?.message).toMatch(/outside srcDir/);
    expect(existsSync(dir)).toBe(false);
  });

  it('an absolute theme file name is rejected', async () => {
    const src = fixtureSrc();
    const absolute = join(src, 'semantic.json');
    const error = await rejection(
      buildTokens({
        srcDir: src,
        outDir: outDir(),
        themes: [{ name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: absolute, component: 'component.json' } }],
      }),
    );
    expect(error?.message).toMatch(/outside srcDir|must be relative/);
  });

  it('a missing theme file is rejected naming the file', async () => {
    const src = fixtureSrc();
    const error = await rejection(
      buildTokens({
        srcDir: src,
        outDir: outDir(),
        themes: [{ name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: 'nope.json', component: 'component.json' } }],
      }),
    );
    expect(error?.message).toContain('"nope.json"');
  });

  it('a directory link (symlink, or junction on Windows) that leads outside srcDir is rejected', async (context) => {
    const src = fixtureSrc();
    const outside = join(tempDir(), 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'semantic.json'), JSON.stringify(readReal('semantic')));
    try {
      symlinkSync(outside, join(src, 'linked'), 'junction');
    } catch (error) {
      // skip loudly, and only for the creation of the link itself
      context.skip(`cannot create a symlink or junction on this platform: ${(error as Error).message}`);
      return;
    }
    const dir = outDir();
    const error = await rejection(
      buildTokens({
        srcDir: src,
        outDir: dir,
        themes: [{ name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: 'linked/semantic.json', component: 'component.json' } }],
      }),
    );
    expect(error?.message).toContain('"linked/semantic.json"');
    expect(error?.message).toMatch(/outside srcDir/);
    expect(existsSync(dir)).toBe(false);
  });

  it('a srcDir that is itself a link is followed, and files are checked against its real path', async (context) => {
    const link = join(tempDir(), 'srclink');
    try {
      symlinkSync(realSrcDir, link, 'junction');
    } catch (error) {
      context.skip(`cannot create a symlink or junction on this platform: ${(error as Error).message}`);
      return;
    }
    await buildTokens({ srcDir: link, outDir: outDir() });
  });
});
