// DOM helpers shared by the React and Angular adapters, so both read and act on the rendered component the same way.
// Only the adapters import this module (it runs in Vitest browser mode); the contracts and the harness stay free of
// the DOM and of any framework.
import { userEvent } from 'vitest/browser';
import { observedAria } from './validate';
import type { ComponentContract, Observation, Step } from './types';

/** Maps the part names of a contract to the rendered elements (`null` when a part is not rendered). */
export type PartLocator = (part: string) => Element | null;

/** Key of the observation that holds ARIA found on elements inside the component that are not a part (e.g. a host). */
export const OUTSIDE_PARTS = '(outside parts)';

/** `role`, `tabindex` and every `aria-*` attribute present on an element. */
const ariaOf = (element: Element) =>
  element.getAttributeNames().filter((name) => name === 'role' || name === 'tabindex' || name.startsWith('aria-'));

/**
 * The `aria` field of an observation. For each rendered part: every `role`, `tabindex` and `aria-*` attribute present,
 * plus the floor that `observedAria` lists (`null` when absent), so an attribute only one implementation adds still
 * shows in a parity comparison. With `scope` (the mount container), the same attributes on any other element inside it
 * (a framework host, a wrapper) are reported under `OUTSIDE_PARTS` as `"<tag>[<n>] <attribute>"`.
 */
export function readAria(contract: ComponentContract, locate: PartLocator, scope?: Element | null): Observation['aria'] {
  const aria: Observation['aria'] = {};
  const parts = new Set<Element>();
  for (const [part, floor] of Object.entries(observedAria(contract))) {
    const element = locate(part);
    if (!element) continue;
    parts.add(element);
    aria[part] = Object.fromEntries([...new Set([...floor, ...ariaOf(element)])].sort().map((name) => [name, element.getAttribute(name)]));
  }
  const outside: Record<string, string | null> = {};
  let n = 0;
  for (const element of scope?.querySelectorAll('*') ?? []) {
    const names = parts.has(element) ? [] : ariaOf(element);
    if (names.length === 0) continue;
    for (const name of names) outside[`${element.tagName.toLowerCase()}[${n}] ${name}`] = element.getAttribute(name);
    n += 1;
  }
  if (n > 0) aria[OUTSIDE_PARTS] = outside;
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
