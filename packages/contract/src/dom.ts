// DOM helpers shared by the React and Angular adapters, so both read and act on the rendered component the same way.
// Only the adapters import this module (it runs in Vitest browser mode); the contracts and the harness stay free of
// the DOM and of any framework.
import { userEvent } from 'vitest/browser';
import { observedAria } from './validate';
import type { ComponentContract, Observation, Step } from './types';

/** Maps the part names of a contract to the rendered elements (`null` when a part is not rendered). */
export type PartLocator = (part: string) => Element | null;

/** The `aria` field of an observation: for each rendered part, the attributes `observedAria` lists (`null` when absent). */
export function readAria(contract: ComponentContract, locate: PartLocator): Observation['aria'] {
  const aria: Observation['aria'] = {};
  for (const [part, names] of Object.entries(observedAria(contract))) {
    const element = locate(part);
    if (element) aria[part] = Object.fromEntries(names.map((name) => [name, element.getAttribute(name)]));
  }
  return aria;
}

/** The part that has focus (the part itself, else the part that contains it), or `null` when focus is outside the component. */
export function focusedPart(contract: ComponentContract, locate: PartLocator): string | null {
  const active = document.activeElement;
  if (!active || active === document.body) return null;
  return contract.parts.find((part) => locate(part) === active) ?? contract.parts.find((part) => locate(part)?.contains(active)) ?? null;
}

/**
 * Performs a DOM step on its part: `focus` and `blur` call the element methods, `click` is a real pointer click.
 * `setProps` belongs to the adapter; `press` and `type` are added here by the first component with a keyboard map.
 */
export async function performDomStep(step: Exclude<Step, { kind: 'setProps' }>, locate: PartLocator): Promise<void> {
  if (step.kind === 'press' || step.kind === 'type') throw new Error(`step "${step.kind}" is not supported yet`);
  const element = locate(step.target);
  if (!element) throw new Error(`part "${step.target}" is not rendered`);
  if (step.kind === 'focus') (element as HTMLElement | SVGElement).focus();
  else if (step.kind === 'blur') (element as HTMLElement | SVGElement).blur();
  else await userEvent.click(element);
}
