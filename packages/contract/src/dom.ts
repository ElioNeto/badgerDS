// DOM helpers shared by the React and Angular adapters, so both read and act on the rendered component the same way.
// Only the adapters import this module (it runs in Vitest browser mode); the contracts and the harness stay free of
// the DOM and of any framework.
import { userEvent } from 'vitest/browser';
import { observedAria } from './validate';
import type { ComponentContract, JsonValue, Observation, Step } from './types';

/** Maps the part names of a contract to the rendered elements (`null` when a part is not rendered). */
export type PartLocator = (part: string) => Element | null;

/** Key of the observation that holds ARIA found on elements inside the component that are not a part (e.g. a host). */
export const OUTSIDE_PARTS = '(outside parts)';

/** `role`, `tabindex` and every `aria-*` attribute present on an element. */
const ariaOf = (element: Element) =>
  element.getAttributeNames().filter((name) => name === 'role' || name === 'tabindex' || name.startsWith('aria-'));

function normalizeComboboxAria(contract: ComponentContract, locate: PartLocator, aria: Observation['aria']) {
  const root = contract.name === 'combobox' ? locate('root') : null;
  if (!root) return;
  const popup = locate('listbox');
  const controls = root.getAttribute('aria-controls');
  if (controls != null) {
    const target = root.ownerDocument.getElementById(controls);
    if (!target || target !== popup || target.getAttribute('role') !== 'listbox') throw new Error(`combobox aria-controls does not reference its listbox: ${controls}`);
    aria.root['aria-controls'] = '@listbox';
  }
  const active = root.getAttribute('aria-activedescendant');
  if (active == null) return;
  const target = root.ownerDocument.getElementById(active);
  const options = Array.from(popup?.querySelectorAll('[role="option"]') ?? []);
  if (!target || !options.includes(target)) throw new Error(`combobox aria-activedescendant does not reference an option in its listbox: ${active}`);
  const part = contract.parts.find((name) => locate(name) === target);
  aria.root['aria-activedescendant'] = part ? `@${part}` : `@option[${options.indexOf(target)}]`;
}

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
    aria[part] = Object.fromEntries([...new Set([...floor, ...ariaOf(element)])].sort().map((name) => {
      const implicitStatus = name === 'role' && element instanceof HTMLOutputElement;
      return [name, element.getAttribute(name) ?? (implicitStatus ? 'status' : null)];
    }));
  }
  normalizeComboboxAria(contract, locate, aria);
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
 * A disabled control, or the label of one. A user can click it and nothing happens; Playwright would wait for it to
 * become enabled instead, so the click on it is forced.
 */
const isDisabledTarget = (element: Element) =>
  element.matches(':disabled') || !!element.closest('[aria-disabled="true"]') || element.closest('label')?.control?.matches(':disabled') === true;

/** Escapes the characters the keyboard syntax of userEvent reads as key descriptors. */
const literal = (text: string) => text.replace(/[{[]/g, (c) => c + c);

/** `Enter` -> `{Enter}`, ` ` -> ` `, `Shift+Tab` -> `{Shift>}{Tab}{/Shift}`: a contract key in the userEvent syntax. */
function keyboardOf(key: string): string {
  const keys = key === '+' ? ['+'] : key.split('+');
  const main = keys.pop()!;
  const press = main.length === 1 ? literal(main) : `{${main}}`;
  return keys.reduceRight((inner, modifier) => `{${modifier}>}${inner}{/${modifier}}`, press);
}

/**
 * Performs a DOM step on its part: `focus` and `blur` call the element methods, `click` is a real pointer click (forced
 * on a disabled control or its label),
 * `press` a real key press (after focusing its target, if it has one) and `type` real typing. `setProps`, `submit` and
 * `reset` belong to the adapter.
 */
export async function performDomStep(step: Exclude<Step, { kind: 'setProps' }>, locate: PartLocator): Promise<void> {
  if (step.kind === 'submit' || step.kind === 'reset') throw new Error(`step "${step.kind}" belongs to a form adapter`);
  if (step.target === undefined) {
    if (step.kind === 'press') await userEvent.keyboard(keyboardOf(step.key));
    else if (step.kind === 'type') await userEvent.keyboard(literal(step.text));
    return;
  }
  const element = locate(step.target);
  if (!element) throw new Error(`part "${step.target}" is not rendered`);
  if (step.kind === 'focus') (element as HTMLElement | SVGElement).focus();
  else if (step.kind === 'blur') (element as HTMLElement | SVGElement).blur();
  else if (step.kind === 'click') await userEvent.click(element, { force: isDisabledTarget(element) });
  else if (step.kind === 'type') await userEvent.type(element, literal(step.text));
  else {
    (element as HTMLElement | SVGElement).focus();
    await userEvent.keyboard(keyboardOf(step.key));
  }
}

/** The native form data of `form` as `[name, value]` strings (files by name), what a submit would send. */
export function formEntries(form: HTMLFormElement): [string, string][] {
  return [...new FormData(form)].map(([name, value]) => [name, typeof value === 'string' ? value : value.name]);
}

/**
 * The focus ring of `control`, read while it has keyboard focus: whether it draws an outline, whether the outline is
 * inset (negative offset), and whether the whole ring (offset plus width) falls inside its `.bds-focus-room` wrapper,
 * the composition that keeps it from being clipped (`false` without a wrapper).
 */
export function focusRing(control: Element): { drawn: boolean; inset: boolean; inRoom: boolean } {
  const style = getComputedStyle(control);
  const width = Number.parseFloat(style.outlineWidth) || 0;
  const offset = Number.parseFloat(style.outlineOffset) || 0;
  const drawn = style.outlineStyle !== 'none' && width > 0;
  const room = control.closest('.bds-focus-room');
  if (!room) return { drawn, inset: offset < 0, inRoom: false };
  const reach = width + Math.max(0, offset);
  const c = control.getBoundingClientRect();
  const r = room.getBoundingClientRect();
  const inRoom = c.left - reach >= r.left - 0.5 && c.top - reach >= r.top - 0.5 && c.right + reach <= r.right + 0.5 && c.bottom + reach <= r.bottom + 0.5;
  return { drawn, inset: offset < 0, inRoom };
}

/** The detail an adapter records for an event: a DOM or React event object is not observed (`null`), a value is. */
export function eventDetail(value: unknown): JsonValue {
  if (value instanceof Event || (typeof value === 'object' && value !== null && 'nativeEvent' in value)) return null;
  return value as JsonValue;
}
