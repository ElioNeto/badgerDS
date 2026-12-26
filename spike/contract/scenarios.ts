// Shared scenario contract for the F0 spike. Every implementation (A and B) must pass the nine
// scenarios in the four modes. Pure TypeScript with no DOM or framework import: the Host is the only
// way a scenario touches the implementation, so the same assertions run in React and in Angular.

export const scenarioIds = [
  'value',
  'validation',
  'submit',
  'reset',
  'disabled',
  'touched',
  'dialog-focus',
  'dialog-return-focus',
  'tooltip-keyboard',
] as const;
export type ScenarioId = (typeof scenarioIds)[number];

export const modes = ['react-controlled', 'react-uncontrolled', 'angular-reactive', 'angular-template'] as const;
export type Mode = (typeof modes)[number];

export type FixtureName = 'form' | 'dialog' | 'tooltip';

export type MountOptions = { mode: Mode; fixture: FixtureName; disabled?: boolean };

/** State read from the element under test itself (element id `field`). */
export type ElementState = { value: string; touched: boolean; valid: boolean; disabled: boolean };

/** State kept by the form model of the host framework (FormGroup, ngModel, React state or FormData). */
export type FormModelState = {
  value: string;
  touched: boolean;
  valid: boolean;
  /** Fields delivered by the last submit; `null` when nothing was submitted. */
  submitted: Record<string, string> | null;
};

export type FormState = {
  element: ElementState;
  form: FormModelState;
  /**
   * Effective state read from the real DOM, never from a callback or flag of the harness: visible means
   * the element exists, is not `hidden` or aria-hidden, and is not display:none or visibility:hidden.
   */
  ui: { dialogVisible: boolean; focusInDialog: boolean; tooltipVisible: boolean };
};

/**
 * Fixture element ids: `field`, `submit`, `reset` (form); `dialog-trigger`, `dialog-first`,
 * `dialog-last` (dialog); `tooltip-trigger` (tooltip).
 */
export interface Host {
  mount(options: MountOptions): Promise<void>;
  type(id: string, text: string): Promise<void>;
  /** Presses a key. With `targetId`, that element receives focus first. */
  press(key: string, targetId?: string): Promise<void>;
  blur(id: string): Promise<void>;
  activeElementId(): Promise<string | null>;
  formState(): Promise<FormState>;
}

export type Scenario = { id: ScenarioId; mode: Mode; run(host: Host): Promise<void> };

export class ScenarioAssertionError extends Error {
  override readonly name = 'ScenarioAssertionError';
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new ScenarioAssertionError(message);
}

type Body = (host: Host, mode: Mode) => Promise<void>;

const bodies: Record<ScenarioId, Body> = {
  async value(host, mode) {
    await host.mount({ mode, fixture: 'form' });
    await host.type('field', 'abc');
    const s = await host.formState();
    check(s.element.value === 'abc', 'element value not abc');
    check(s.form.value === 'abc', 'form value not abc');
  },
  async validation(host, mode) {
    await host.mount({ mode, fixture: 'form' });
    const before = await host.formState();
    check(!before.element.valid && !before.form.valid, 'empty required field is valid');
    await host.type('field', 'abc');
    const after = await host.formState();
    check(after.element.valid && after.form.valid, 'filled required field is invalid');
  },
  async submit(host, mode) {
    await host.mount({ mode, fixture: 'form' });
    await host.type('field', 'abc');
    await host.press('Enter', 'submit');
    const s = await host.formState();
    check(s.form.submitted !== null, 'form not submitted');
    check(s.form.submitted?.field === 'abc', 'submit did not deliver the value');
  },
  async reset(host, mode) {
    await host.mount({ mode, fixture: 'form' });
    await host.type('field', 'abc');
    await host.blur('field');
    const before = await host.formState();
    check(before.element.touched && before.form.touched, 'precondition: field not touched before reset');
    await host.press('Enter', 'reset');
    const s = await host.formState();
    check(s.element.value === '' && s.form.value === '', 'value not cleared');
    check(!s.element.touched && !s.form.touched, 'touched not cleared');
  },
  async disabled(host, mode) {
    await host.mount({ mode, fixture: 'form', disabled: true });
    await host.type('field', 'abc');
    const typed = await host.formState();
    check(typed.element.disabled, 'field is not disabled');
    check(typed.element.value === '', 'disabled field accepted typing');
    await host.press('Enter', 'submit');
    const s = await host.formState();
    check(s.form.submitted !== null, 'form not submitted');
    check(!('field' in (s.form.submitted ?? {})), 'disabled field went in the submit');
  },
  async touched(host, mode) {
    await host.mount({ mode, fixture: 'form' });
    const before = await host.formState();
    check(!before.element.touched && !before.form.touched, 'touched before blur');
    await host.type('field', 'a');
    await host.blur('field');
    const s = await host.formState();
    check(s.element.touched && s.form.touched, 'blur did not mark touched');
  },
  async 'dialog-focus'(host, mode) {
    await host.mount({ mode, fixture: 'dialog' });
    check(!(await host.formState()).ui.dialogVisible, 'dialog visible before open');
    await host.press('Enter', 'dialog-trigger');
    const opened = (await host.formState()).ui;
    check(opened.dialogVisible, 'dialog not visible after open');
    check(opened.focusInDialog, 'focus did not move into the dialog');
    check((await host.activeElementId()) === 'dialog-first', 'focus is not on the first dialog element');
    await host.press('Tab');
    check((await host.activeElementId()) === 'dialog-last', 'Tab did not reach the last element');
    await host.press('Tab');
    check((await host.activeElementId()) === 'dialog-first', 'Tab did not cycle inside the dialog');
    check((await host.formState()).ui.focusInDialog, 'focus left the dialog while cycling');
    await host.press('Escape');
    check(!(await host.formState()).ui.dialogVisible, 'dialog still visible after Esc');
  },
  async 'dialog-return-focus'(host, mode) {
    await host.mount({ mode, fixture: 'dialog' });
    await host.press('Enter', 'dialog-trigger');
    const opened = (await host.formState()).ui;
    check(opened.dialogVisible, 'dialog not visible after open');
    check(opened.focusInDialog, 'focus not inside the dialog before Esc');
    await host.press('Escape');
    check(!(await host.formState()).ui.dialogVisible, 'dialog still visible after Esc');
    check((await host.activeElementId()) === 'dialog-trigger', 'focus did not return to the trigger');
  },
  async 'tooltip-keyboard'(host, mode) {
    await host.mount({ mode, fixture: 'tooltip' });
    check(!(await host.formState()).ui.tooltipVisible, 'tooltip visible before focus');
    await host.press('Tab', 'tooltip-before');
    check((await host.activeElementId()) === 'tooltip-trigger', 'Tab did not reach the tooltip trigger');
    check((await host.formState()).ui.tooltipVisible, 'tooltip not visible on focus');
    await host.press('Escape');
    check(!(await host.formState()).ui.tooltipVisible, 'tooltip still visible after Esc');
  },
};

export const scenarios: Scenario[] = modes.flatMap((mode) =>
  scenarioIds.map((id): Scenario => ({ id, mode, run: (host) => bodies[id](host, mode) })),
);
