// Structural checks of a component contract, run over every file in src/components/ by test/contract.test.ts.
import type { ComponentContract, Scenario, Step } from './types';

function duplicates(names: string[]): string[] {
  return [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
}

/** Every problem of the contract, as readable lines; `[]` when it is valid. */
export function validateContract(contract: ComponentContract): string[] {
  const problems: string[] = [];
  const parts = new Set(contract.parts);
  const scenarioProps = [...contract.props, ...(contract.fixtureProps ?? [])];
  const props = new Set(scenarioProps.map((p) => p.name));
  const states = new Set(contract.states.map((s) => s.name));
  const events = new Set(contract.events.map((e) => e.name));
  const required = new Set(scenarioProps.filter((p) => p.required).map((p) => p.name));

  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(contract.name)) problems.push(`name "${contract.name}" is not kebab-case`);
  if (!parts.has('root')) problems.push('parts must include "root"');
  for (const [kind, names] of [
    ['part', contract.parts],
    ['prop', scenarioProps.map((p) => p.name)],
    ['event', contract.events.map((e) => e.name)],
    ['state', contract.states.map((s) => s.name)],
    ['scenario', [...contract.scenarios, ...(contract.formScenarios ?? [])].map((s) => s.name)],
  ] as const) {
    for (const name of duplicates([...names])) problems.push(`duplicate ${kind} "${name}"`);
  }
  for (const key of contract.keyboard) {
    if (!parts.has(key.target)) problems.push(`keyboard "${key.key}" targets unknown part "${key.target}"`);
    if (!key.apg.trim()) problems.push(`keyboard "${key.key}" has no APG reference`);
  }
  const all = [...contract.scenarios, ...(contract.formScenarios ?? [])];
  for (const state of states) {
    if (!all.some((s) => s.states.includes(state))) problems.push(`state "${state}" has no scenario`);
  }
  const checkInputs = (scenario: Scenario, at: string) => {
    for (const state of scenario.states) if (!states.has(state)) problems.push(`${at}: unknown state "${state}"`);
    for (const prop of required) if (!(prop in scenario.props)) problems.push(`${at}: missing required prop "${prop}"`);
    for (const prop of Object.keys(scenario.props)) if (!props.has(prop)) problems.push(`${at}: unknown prop "${prop}"`);
  };
  const checkStep = (step: Step, at: string, form: boolean) => {
    if (!form && (step.kind === 'submit' || step.kind === 'reset')) problems.push(`${at} "${step.kind}" belongs to a form scenario`);
    if ('target' in step && step.target !== undefined && !parts.has(step.target)) problems.push(`${at} targets unknown part "${step.target}"`);
    if (step.kind !== 'setProps') return;
    for (const prop of Object.keys(step.props)) {
      if (!props.has(prop)) problems.push(`${at} sets unknown prop "${prop}"`);
    }
  };
  const checkScenario = (scenario: Scenario, at: string, form: boolean) => {
    checkInputs(scenario, at);
    scenario.steps.forEach((step, i) => checkStep(step, `${at}: step ${i}`, form));
    for (const part of Object.keys(scenario.expect.aria ?? {})) if (!parts.has(part)) problems.push(`${at}: expects unknown part "${part}"`);
    for (const event of scenario.expect.events ?? []) if (!events.has(event.name)) problems.push(`${at}: expects unknown event "${event.name}"`);
    if (!form && scenario.expect.form) problems.push(`${at}: expects "form" outside a form scenario`);
  };
  for (const scenario of contract.scenarios) checkScenario(scenario, `scenario "${scenario.name}"`, false);
  for (const scenario of contract.formScenarios ?? []) checkScenario(scenario, `form scenario "${scenario.name}"`, true);
  return problems;
}

/**
 * The attributes an adapter reads for each part: `role` and every attribute that some scenario (plain or form) expects on that part,
 * sorted. Both adapters read the same list, so an attribute absent on one side shows as `null` against a value.
 */
export function observedAria(contract: ComponentContract): Record<string, string[]> {
  const names: Record<string, Set<string>> = Object.fromEntries(contract.parts.map((part) => [part, new Set(['role'])]));
  for (const scenario of [...contract.scenarios, ...(contract.formScenarios ?? [])]) {
    for (const [part, attrs] of Object.entries(scenario.expect.aria ?? {})) for (const name of Object.keys(attrs)) names[part]?.add(name);
  }
  return Object.fromEntries(Object.entries(names).map(([part, set]) => [part, [...set].sort()]));
}
