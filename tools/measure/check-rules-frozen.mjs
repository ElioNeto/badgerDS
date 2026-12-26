// Confere que uma revisao medida deriva do commit de pre-registro das regras e que a secao
// "Regras pre-registradas" do ADR-0001 nao mudou entre os dois.
import { spawnSync } from 'node:child_process';

export const ADR_PATH = 'docs/adr/0001-delivery-architecture.md';
export const RULES_HEADING = '## Regras pré-registradas';

/**
 * Returns the rules section (heading line through the line before the next level-2 heading), or null.
 * @param {string} text
 * @returns {string | null}
 */
export function extractRulesSection(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trimEnd() === RULES_HEADING);
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  if (end < 0) end = lines.length;
  // Only trailing blank lines are dropped (appending a new section after the rules is not a change);
  // every other character, including trailing spaces of the last content line, is compared.
  while (end > start + 1 && lines[end - 1].trim() === '') end -= 1;
  return lines.slice(start, end).join('\n') + '\n';
}

function run(args, { cwd, env }) {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  // Spawn failure (git missing, invalid cwd): no status and no output to read.
  if (r.error) throw new Error(`could not run git ${args[0]} in ${cwd}: ${r.error.message}`);
  return r;
}

function sectionAt(rev, o) {
  const r = run(['show', `${rev}:${ADR_PATH}`], o);
  if (r.status !== 0) return null;
  return extractRulesSection(r.stdout);
}

/**
 * @param {string} rulesSha SHA of the pre-registration commit (author's receipt).
 * @param {string} head SHA actually measured (one per build of A and of B).
 * @param {{cwd?: string, env?: NodeJS.ProcessEnv}} [options]
 * @returns {{ancestor: boolean, sectionUnchanged: boolean}}
 */
export function checkRulesFrozen(rulesSha, head, { cwd = process.cwd(), env = process.env } = {}) {
  const o = { cwd, env };
  const mb = run(['merge-base', '--is-ancestor', rulesSha, head], o);
  if (mb.status !== 0 && mb.status !== 1) {
    throw new Error(`git merge-base --is-ancestor ${rulesSha} ${head} failed: ${mb.stderr.trim()}`);
  }
  const before = sectionAt(rulesSha, o);
  const after = sectionAt(head, o);
  return { ancestor: mb.status === 0, sectionUnchanged: before !== null && before === after };
}
