// Requirements for Task 13 from the DTCG rehearsal README (section C), each with a test, plus the
// profile rules carried over from the rehearsal (spike/dtcg-rehearsal/rehearsal.test.ts).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { findDuplicateKeys, parseTokenJson } from '../scripts/json-duplicates.mjs';
import { assertProfile, assertProfileSet } from '../scripts/profile.mjs';
import { validateTokenDocument } from '../scripts/validate.mjs';
import { cleanup, fixtureSrc, readReal, realSrcDir, tempDir } from './fixtures';

afterAll(cleanup);

const px = { $type: 'dimension', $value: { value: 1, unit: 'px' } };
const family = (value: unknown) => ({ font: { body: { $type: 'fontFamily', $value: value } } });
const ch = (code: number) => String.fromCharCode(code);
const outDir = () => join(tempDir(), 'dist');

describe('the real token files pass the gate', () => {
  it('schema, profile and cross-file check accept primitive, semantic and component', () => {
    const docs = (['primitive', 'semantic', 'component'] as const).map((layer) => ({ label: `${layer}.json`, document: readReal(layer) }));
    for (const { label, document } of docs) {
      expect(validateTokenDocument(document), `${label} schema`).toEqual([]);
      expect(() => assertProfile(document, label), `${label} profile`).not.toThrow();
    }
    expect(() => assertProfileSet(docs)).not.toThrow();
  });
});

describe('duplicate JSON keys are detected before JSON.parse', () => {
  it('reports the path of a repeated key at the root, nested and inside an array', () => {
    expect(findDuplicateKeys('{"a":1,"a":2}')).toEqual([['a']]);
    expect(findDuplicateKeys('{"g":{"t":{"$value":1,"$extensions":{"k":1},"$extensions":{}}}}')).toEqual([['g', 't', '$extensions']]);
    expect(findDuplicateKeys('{"a":[{"x":1,"x":2}]}')).toEqual([['a', '0', 'x']]);
  });

  it('compares keys after unescaping, so "a" and "\\u0061" are the same key', () => {
    expect(findDuplicateKeys('{"a":1,"\\u0061":2}')).toEqual([['a']]);
  });

  it('does not flag the same key in different objects, nor a key that only appears inside a string', () => {
    expect(findDuplicateKeys('{"a":{"x":1},"b":{"x":2},"s":"{\\"x\\":1,\\"x\\":2}"}')).toEqual([]);
  });

  it('parseTokenJson rejects with the file and the key, and JSON.parse alone would have hidden it', () => {
    const text = '{"x":{"$type":"dimension","$value":{"value":1,"unit":"px"},"$extensions":{"com.example.tool":{"a":1}},"$extensions":{}}}';
    // the last duplicate wins in JSON.parse: the overwritten extension would pass the gate
    expect(() => assertProfile(JSON.parse(text))).not.toThrow();
    expect(() => parseTokenJson(text, 'semantic.json')).toThrow(/semantic\.json: duplicate key "\$extensions" at "x"/);
    expect(parseTokenJson('{"a":1}', 'ok.json')).toEqual({ a: 1 });
  });

  it('the build rejects a source file with a duplicate key and writes nothing', async () => {
    const src = fixtureSrc({ semantic: '{"a":{"$type":"dimension","$value":"{space.1}","$value":"{space.2}"}}' });
    const dir = outDir();
    await expect(buildTokens({ srcDir: src, outDir: dir })).rejects.toThrow(/semantic\.json: duplicate key "\$value" at "a"/);
    expect(existsSync(dir), 'no output written').toBe(false);
  });

  it('a syntax error is still reported by JSON.parse', () => {
    expect(() => parseTokenJson('{"a":', 'broken.json')).toThrow(/broken\.json/);
  });
});

describe('traversal places outside the object tree', () => {
  it('an array where a group or token is expected is rejected, naming the path', () => {
    expect(() => assertProfile({ g: { items: [{ $type: 'dimension', $value: { value: 1, unit: 'px' }, $extensions: { 'com.example.tool': 1 } }] } })).toThrow(
      /token "g\.items": an array is not allowed where a group or token is expected/,
    );
    expect(() => assertProfile({ g: { items: [{ $ref: '#/a' }] } })).toThrow(/token "g\.items": an array is not allowed/);
    expect(() => assertProfile({ list: [1, 2] })).toThrow(/token "list": an array is not allowed/);
  });

  it('$extensions inside $value is rejected, in an object, in a list and when empty', () => {
    const inObject = { c: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0], $extensions: { 'com.example.tool': { x: 1 } } } } };
    const inList = { f: { $type: 'fontFamily', $value: ['Inter', { $extensions: { 'com.example.tool': 1 } }] } };
    const empty = { c: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0], $extensions: {} } } };
    expect(() => assertProfile(inObject)).toThrow(/token "c": \$extensions is not allowed inside \$value/);
    expect(() => assertProfile(inList)).toThrow(/token "f": \$extensions is not allowed inside \$value/);
    expect(() => assertProfile(empty)).toThrow(/token "c": \$extensions is not allowed inside \$value/);
  });

  it('$ref and $extends inside a value (object or list) are rejected too', () => {
    expect(() => assertProfile({ c: { $type: 'color', $value: { colorSpace: 'srgb', components: [{ $ref: '#/a' }, 0, 0] } } })).toThrow(/token "c": uses \$ref/);
    expect(() => assertProfile({ f: { $type: 'fontFamily', $value: [{ $extends: '{a}' }] } })).toThrow(/token "f": uses \$extends/);
  });
});

describe('metadata fields ($description, $deprecated)', () => {
  const described = (extra: Record<string, unknown>) => ({ a: { ...px, ...extra } });

  it('policy: $description is a single-line string of at most 400 characters with no control character and no comment terminator', () => {
    expect(() => assertProfile(described({ $description: 'A plain, single-line description.' }))).not.toThrow();
    expect(() => assertProfile(described({ $description: 'line one\nline two' }))).toThrow(/token "a": \$description contains a control or separator character/);
    expect(() => assertProfile(described({ $description: `bad${ch(0x2028)}text` }))).toThrow(/token "a": \$description contains a control or separator character/);
    expect(() => assertProfile(described({ $description: 'ends */ the comment' }))).toThrow(/token "a": \$description contains "\*\/"/);
    expect(() => assertProfile(described({ $description: 'x'.repeat(401) }))).toThrow(/token "a": \$description is longer than 400 characters/);
    expect(() => assertProfile(described({ $description: 5 }))).toThrow(/token "a": \$description must be a string/);
  });

  it('policy: $deprecated is a boolean or a string that follows the same text rule', () => {
    expect(() => assertProfile(described({ $deprecated: true }))).not.toThrow();
    expect(() => assertProfile(described({ $deprecated: 'Use color.surface.base instead.' }))).not.toThrow();
    expect(() => assertProfile(described({ $deprecated: 'a\nb' }))).toThrow(/token "a": \$deprecated contains a control or separator character/);
    expect(() => assertProfile(described({ $deprecated: 1 }))).toThrow(/token "a": \$deprecated must be a boolean or a string/);
  });

  it('policy: metadata is checked on groups and on $root too, and an unknown $ property is rejected', () => {
    expect(() => assertProfile({ g: { $description: 'a\nb', t: px } })).toThrow(/token "g": \$description contains a control or separator character/);
    expect(() => assertProfile({ g: { $root: { ...px, $description: 'a\nb' } } })).toThrow(/token "g\.\$root": \$description contains/);
    expect(() => assertProfile(described({ $vendor: 1 }))).toThrow(/token "a": unknown property "\$vendor"/);
  });

  it('a description with a comment terminator cannot reach the generated css: the gate stops it first', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), a: { ...px, $description: 'x */ :root { --pwn: 1; } /*' } } });
    const dir = outDir();
    await expect(buildTokens({ srcDir: src, outDir: dir })).rejects.toThrow(/token "a": \$description contains "\*\/"/);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('an alias to a token with non-empty $extensions', () => {
  const extended = { a: { ...px, $extensions: { 'com.example.tool': { x: 1 } } } };

  it('is rejected at the alias, naming the alias and the target, before the target is reported', () => {
    const docs = [
      { label: 'primitive.json', document: extended },
      { label: 'semantic.json', document: { group: { b: { $type: 'dimension', $value: '{a}' } } } },
    ];
    expect(() => assertProfileSet(docs)).toThrow(/semantic\.json: profile violation at token "group\.b": aliases "a", which has non-empty \$extensions/);
  });

  it('follows a chain of aliases', () => {
    const docs = [
      { label: 'primitive.json', document: extended },
      { label: 'semantic.json', document: { b: { $type: 'dimension', $value: '{a}' }, c: { $type: 'dimension', $value: '{b}' } } },
    ];
    expect(() => assertProfileSet(docs)).toThrow(/semantic\.json: profile violation at token "b": aliases "a"/);
  });

  it('the target itself is still rejected when it is checked alone', () => {
    expect(() => assertProfile(extended, 'primitive.json')).toThrow(/primitive\.json: profile violation at token "a": custom \$extensions are not allowed/);
  });

  it('an alias to a token with empty $extensions is fine', () => {
    const docs = [
      { label: 'primitive.json', document: { a: { ...px, $extensions: {} } } },
      { label: 'semantic.json', document: { b: { $type: 'dimension', $value: '{a}' } } },
    ];
    expect(() => assertProfileSet(docs)).not.toThrow();
  });

  it('the build rejects it naming the alias', async () => {
    const src = fixtureSrc({ primitive: { ...readReal('primitive'), ext: extended.a }, semantic: { ...readReal('semantic'), viaExt: { $type: 'dimension', $value: '{ext}' } } });
    await expect(buildTokens({ srcDir: src, outDir: outDir() })).rejects.toThrow(/semantic\.json: profile violation at token "viaExt": aliases "ext"/);
  });
});

describe('broken aliases are named by the gate (Style Dictionary does not name them unless verbose)', () => {
  it('a missing target is rejected at the alias, also when the target is a group', () => {
    expect(() => assertProfileSet([{ label: 'semantic.json', document: { g: { a: { $type: 'dimension', $value: '{nope.target}' } } } }])).toThrow(
      /semantic\.json: profile violation at token "g\.a": alias \{nope\.target\} has no target token/,
    );
    expect(() => assertProfileSet([{ label: 'semantic.json', document: { g: { t: px }, a: { $type: 'dimension', $value: '{g}' } } }])).toThrow(/token "a": alias \{g\} has no target token/);
  });

  it('a cycle is rejected at its first token, listing the chain; a self alias too', () => {
    const cycle = { a: { $type: 'dimension', $value: '{b}' }, b: { $type: 'dimension', $value: '{c}' }, c: { $type: 'dimension', $value: '{a}' } };
    expect(() => assertProfileSet([{ label: 'x.json', document: cycle }])).toThrow(/x\.json: profile violation at token "a": circular alias: a -> b -> c -> a/);
    expect(() => assertProfileSet([{ label: 'x.json', document: { a: { $type: 'dimension', $value: '{a}' } } }])).toThrow(/token "a": circular alias: a -> a/);
  });

  // Style Dictionary 5.8.1 resolves {g.$root} but the 2025.10 schema does not allow "$" at the start of an alias
  // segment, so that form stops at the schema; {g} passes the schema and fails in Style Dictionary without a name.
  it('through the build: an alias to a group with $root is rejected naming the token, in both spellings', async () => {
    const primitive = { ...readReal('primitive'), grp: { $type: 'dimension', $root: { $value: { value: 3, unit: 'px' } }, size: { $value: { value: 5, unit: 'px' } } } };
    const viaGroup = fixtureSrc({ primitive, semantic: { ...readReal('semantic'), viaGroup: { $type: 'dimension', $value: '{grp}' } } });
    const dir = outDir();
    const error = await buildTokens({ srcDir: viaGroup, outDir: dir }).then(() => undefined, (e: unknown) => e as Error);
    expect(error?.message).toContain('semantic.json: profile violation at token "viaGroup": alias {grp} has no target token (a group is not a token: reference one of its tokens, for example {grp.size})');
    expect(existsSync(dir)).toBe(false);
    const viaRoot = fixtureSrc({ primitive, semantic: { ...readReal('semantic'), viaRoot: { $type: 'dimension', $value: '{grp.$root}' } } });
    // the suggested form is accepted by the whole pipeline
    const viaToken = fixtureSrc({ primitive, semantic: { ...readReal('semantic'), viaToken: { $type: 'dimension', $value: '{grp.size}' } } });
    const okDir = outDir();
    await buildTokens({ srcDir: viaToken, outDir: okDir });
    expect(readFileSync(join(okDir, 'tokens.css'), 'utf8')).toContain('--via-token: var(--grp-size);');
    await expect(buildTokens({ srcDir: viaRoot, outDir: outDir() })).rejects.toThrow('semantic.json is not valid DTCG 2025.10:');
  });

  it('through the build: a cycle through composite values (gradient a -> b -> a) is rejected naming the token', async () => {
    const stop = (alias: string, position: number) => [{ color: alias, position }];
    const src = fixtureSrc({
      semantic: { ...readReal('semantic'), ga: { $type: 'gradient', $value: stop('{gb}', 0) }, gb: { $type: 'gradient', $value: stop('{ga}', 1) } },
    });
    const dir = outDir();
    const error = await buildTokens({ srcDir: src, outDir: dir }).then(() => undefined, (e: unknown) => e as Error);
    expect(error?.message).toMatch(/semantic.json: profile violation at token "ga": circular alias: ga -> gb -> ga/);
    expect(existsSync(dir)).toBe(false);
  });

  it('through the build: an alias chain inside a composite value reaches an $extensions token and is rejected at the alias', async () => {
    const src = fixtureSrc({
      primitive: { ...readReal('primitive'), ext: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0] }, $extensions: { 'com.example.tool': 1 } } },
      semantic: { ...readReal('semantic'), gx: { $type: 'gradient', $value: [{ color: '{ext}', position: 0 }] }, gy: { $type: 'gradient', $value: [{ color: '{color.accent.default}', position: 0 }] } },
    });
    const error = await buildTokens({ srcDir: src, outDir: outDir() }).then(() => undefined, (e: unknown) => e as Error);
    expect(error?.message).toContain('semantic.json: profile violation at token "gx": aliases "ext", which has non-empty $extensions');
  });
});

describe('text inside string values', () => {
  it('pointer-like text (#/a) in the string value of a token without $type stays literal', async () => {
    const src = fixtureSrc({ primitive: { ...readReal('primitive'), note: { $value: '#/a' }, a: { $value: 'target' } } });
    const dir = outDir();
    await buildTokens({ srcDir: src, outDir: dir });
    expect(readFileSync(join(dir, 'tokens.css'), 'utf8')).toContain('--note: #/a;');
    expect((JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')) as { note: string }).note).toBe('#/a');
    expect(readFileSync(join(dir, 'tokens.d.ts'), 'utf8')).toMatch(/export const Note\s*:\s*"#\/a";/);
  });

  it('policy: an alias must be the whole value; one embedded after other text (prefix-{a}) is rejected', () => {
    expect(() => assertProfile({ a: { $value: 'x' }, b: { $value: 'prefix-{a}' } })).toThrow(/token "b": an alias must be the whole value, found "prefix-\{a\}"/);
    expect(() => assertProfile({ a: { $value: 'x' }, b: { $value: '{a}-suffix' } })).toThrow(/token "b": an alias must be the whole value/);
    expect(() => assertProfile({ a: { $value: 'x' }, b: { $value: 'pre {a} {a}' } })).toThrow(/token "b": an alias must be the whole value/);
    expect(() => assertProfile(family(['Inter', 'x-{font.y}']))).toThrow(/token "font\.body": an alias must be the whole value/);
    expect(() => assertProfile({ b: { $value: 'stray } brace' } })).toThrow(/token "b": an alias must be the whole value/);
    // a whole alias is fine, in a value and as a member of a composite value
    expect(() => assertProfile({ a: { $value: 'x' }, b: { $value: '{a}' } })).not.toThrow();
  });

  it('the build rejects an embedded alias before Style Dictionary interpolates it, and writes nothing', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), joined: { $value: 'prefix-{color.accent.default}' } } });
    const dir = outDir();
    await expect(buildTokens({ srcDir: src, outDir: dir })).rejects.toThrow(/semantic\.json: profile violation at token "joined": an alias must be the whole value/);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('unsafe characters in names and string values (rule kept: backslash, C0, DEL, C1, U+2028, U+2029)', () => {
  const unsafe: [string, string][] = [
    ['backslash', '\\'],
    ['U+0000 (NUL)', ch(0x00)],
    ['U+0007 (BEL)', ch(0x07)],
    ['TAB', '\t'],
    ['LF', '\n'],
    ['CR', '\r'],
    ['U+001F', ch(0x1f)],
    ['U+007F (DEL)', ch(0x7f)],
    ['U+0080', ch(0x80)],
    ['U+0085 (NEL)', ch(0x85)],
    ['U+009F', ch(0x9f)],
    ['U+2028', ch(0x2028)],
    ['U+2029', ch(0x2029)],
  ];

  it.each(unsafe)('a string value with %s is rejected, naming the token', (_label, char) => {
    expect(() => assertProfile(family(['Example Sans', `bad${char}name`]))).toThrow(/token "font\.body": a string value contains a backslash, control or separator character/);
    expect(() => assertProfile(family(`bad${char}name`))).toThrow(/token "font\.body": a string value contains/);
  });

  it.each(unsafe)('a name with %s is rejected', (_label, char) => {
    expect(() => assertProfile({ [`bad${char}name`]: px })).toThrow(/the name contains a backslash, control or separator character/);
  });

  it('a one-item list ending in a backslash and a backslash followed by n are rejected', () => {
    expect(() => assertProfile(family([`Example${ch(92)}`]))).toThrow(/token "font\.body"/);
    expect(() => assertProfile(family(['Example Sans', `bad${ch(92)}nname`]))).toThrow(/token "font\.body"/);
  });

  it('the characters just outside the rule are accepted: space, U+00A0, U+00A1 and U+2027', () => {
    for (const code of [0x20, 0xa0, 0xa1, 0x2027]) expect(() => assertProfile(family(['Example Sans', `ok${ch(code)}name`])), `U+${code.toString(16)}`).not.toThrow();
  });

  it('the build rejects DEL in a value before anything is written', async () => {
    const src = fixtureSrc({ primitive: { ...readReal('primitive'), font: { family: { $type: 'fontFamily', sans: { $value: ['Inter', `bad${ch(0x7f)}name`] }, mono: { $value: ['JetBrains Mono'] } } } } });
    const dir = outDir();
    await expect(buildTokens({ srcDir: src, outDir: dir })).rejects.toThrow(/primitive\.json: profile violation at token "font\.family\.sans": a string value contains/);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('rules carried over from the rehearsal', () => {
  it('$ref, $extends and custom $extensions are rejected, naming the path, also at $root', () => {
    expect(() => assertProfile({ a: px, group: { b: { $type: 'dimension', $ref: '#/a' } } })).toThrow(/token "group\.b": uses \$ref/);
    expect(() => assertProfile({ x: { y: { ...px, $extensions: { 'com.example.tool': { x: 1 } } } } })).toThrow(/token "x\.y": custom \$extensions are not allowed \(com\.example\.tool\)/);
    expect(() => assertProfile({ outer: { group: { $root: { ...px, $extensions: { 'com.example.tool': { x: 1 } } } } } })).toThrow(/token "outer\.group\.\$root": custom \$extensions/);
    expect(() => assertProfile({ base: { a: px }, $extends: '#/base' })).toThrow(/token "\(root\)": uses \$extends/);
    expect(() => assertProfile({ base: { a: px }, derived: { $extends: '{base}' } })).toThrow(/token "derived": uses \$extends/);
    expect(() => assertProfile({ g: { $root: px, size: px }, g2: { $root: { ...px, $extensions: {} } } })).not.toThrow();
  });

  it('the Resolver Module names are reserved at the root, including "modifiers"', () => {
    for (const name of ['sets', 'resolutionOrder', 'modifiers']) {
      expect(() => assertProfile({ [name]: {} })).toThrow(/reserved by the profile at the root/);
    }
  });

  it('a profile violation stops the build before anything is written', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), bad: { $type: 'dimension', $ref: '#/space/1' } } });
    const dir = outDir();
    await expect(buildTokens({ srcDir: src, outDir: dir })).rejects.toThrow(/semantic\.json: profile violation at token "bad": uses \$ref/);
    expect(existsSync(dir)).toBe(false);
  });

  it('a document the schema rejects stops the build, naming the file', async () => {
    const src = fixtureSrc({ primitive: { c: { $type: 'color', $value: '#1a1a1a' } } });
    await expect(buildTokens({ srcDir: src, outDir: outDir() })).rejects.toThrow(/primitive\.json is not valid DTCG 2025\.10/);
  });

  it('the real source directory exists and holds the three layers', () => {
    for (const layer of ['primitive', 'semantic', 'component']) expect(existsSync(join(realSrcDir, `${layer}.json`)), layer).toBe(true);
  });
});
