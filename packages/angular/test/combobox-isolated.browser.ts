import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { Component, createComponent, getDebugNode, signal, type Type } from '@angular/core';
import { FormControl, FormGroup, FormsModule, NgModel, ReactiveFormsModule } from '@angular/forms';
import { createApplication } from '@angular/platform-browser';
import { expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { BdsCombobox, type ComboboxFilter } from '@teamcode/badgerds-angular';
import { expectNoViolations } from './axe';

const options = [{ value: 'a', label: 'Amber' }, { value: 'b', label: 'Blue', disabled: true }, { value: 'c', label: 'Green' }];
const props = { label: 'Colour', name: 'colour', options, placeholder: 'Choose a colour', noResultsText: 'No colours match.' };

async function mount<T>(component: Type<T>, props: Record<string, unknown>, setup?: (instance: T) => void) {
  const app = await createApplication();
  const host = document.body.appendChild(document.createElement('div'));
  onTestFinished(() => { app.destroy(); host.remove(); });
  const element = host.appendChild(document.createElement('div'));
  const ref = createComponent(component, { hostElement: element, environmentInjector: app.injector });
  for (const [name, value] of Object.entries(props)) ref.setInput(name, value);
  setup?.(ref.instance);
  app.attachView(ref.hostView);
  const settle = async () => {
    app.tick();
    await app.whenStable();
  };
  await settle();
  return { ref, host, element, settle, field: element.querySelector<HTMLInputElement>('input[role="combobox"]')! };
}

function activeOption(field: HTMLInputElement): HTMLElement | null {
  const id = field.getAttribute('aria-activedescendant');
  if (!id) return null;
  const list = document.getElementById(field.getAttribute('aria-controls')!);
  const option = document.getElementById(id);
  expect(option?.getAttribute('role')).toBe('option');
  expect(list?.contains(option)).toBe(true);
  expect(option?.getAttribute('aria-disabled')).toBeNull();
  return option;
}

it('keeps focus on the labelled input during keyboard navigation, then lets Tab leave in either direction', async () => {
  const { ref, host, field, settle } = await mount(BdsCombobox, { ...props, value: 'a' });
  const first = document.createElement('button');
  host.prepend(first);
  first.textContent = 'Before';
  const last = host.appendChild(document.createElement('button'));
  last.textContent = 'After';
  const changes: string[] = [];
  ref.instance.changed.subscribe((value) => changes.push(value));
  first.focus();
  await userEvent.tab();
  await expect.element(page.elementLocator(field)).toHaveAccessibleName('Colour');
  expect(document.activeElement).toBe(field);
  expect(focusRing(field)).toEqual({ drawn: true, inset: false, inRoom: true });

  for (const [key, value] of [['ArrowUp', 'c'], ['Home', 'a'], ['ArrowDown', 'c'], ['ArrowUp', 'a'], ['End', 'c']]) {
    await userEvent.keyboard(`{${key}}`);
    await settle();
    expect(activeOption(field)?.dataset.value).toBe(value);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('Amber');
  }
  await expectNoViolations(host, { theme: 'dark' });
  await userEvent.keyboard('{Escape}');
  await settle();
  expect(field.getAttribute('aria-expanded')).toBe('false');
  expect(activeOption(field)).toBeNull();
  expect(field.value).toBe('Amber');

  for (const [direction, target] of [[false, last], [true, first]] as const) {
    field.focus();
    await userEvent.keyboard('{ArrowDown}{End}');
    await userEvent.tab({ shift: direction });
    await settle();
    expect(document.activeElement).toBe(target);
    expect(field.getAttribute('aria-controls')).toBeNull();
    expect(activeOption(field)).toBeNull();
    expect(field.value).toBe('Amber');
  }
  expect(changes).toEqual([]);
});

it('applies a custom filter, keeps the live region mounted and removes obsolete active references', async () => {
  const filter: ComboboxFilter = (query, option) => option.value.startsWith(query);
  const { ref, element, field, settle } = await mount(BdsCombobox, { ...props, value: 'a', filter });
  const status = element.querySelector('[aria-live="polite"]')!;
  const changes: string[] = [];
  ref.instance.changed.subscribe((value) => changes.push(value));
  expect(status.textContent).toBe('');
  await userEvent.fill(field, 'Green');
  await settle();
  expect(status.textContent).toBe(props.noResultsText);
  expect(activeOption(field)).toBeNull();
  await expectNoViolations(element, { theme: 'dark' });
  await userEvent.keyboard('{Enter}{Escape}');
  await settle();
  expect(field.value).toBe('Amber');
  expect(status.textContent).toBe('');

  await userEvent.fill(field, 'c');
  await userEvent.keyboard('{End}');
  await settle();
  expect(activeOption(field)?.textContent).toBe('Green');
  ref.setInput('options', options.slice(0, 2));
  await settle();
  expect(activeOption(field)).toBeNull();
  expect(element.querySelector('[aria-live="polite"]')).toBe(status);
  expect(status.textContent).toBe(props.noResultsText);
  ref.setInput('options', options);
  await settle();
  await userEvent.keyboard('{End}{Enter}');
  await settle();
  expect(field.value).toBe('Green');
  expect(activeOption(field)).toBeNull();
  expect(changes).toEqual(['c']);
});

it('matches labels without regard to case and commits only an enabled pointer choice', async () => {
  const { ref, element, field, settle } = await mount(BdsCombobox, props);
  const changes: string[] = [];
  ref.instance.changed.subscribe((value) => changes.push(value));
  await userEvent.fill(field, 'rEe');
  await settle();
  expect([...element.querySelectorAll('[role="option"]')].map((option) => option.textContent)).toEqual(['Green']);
  await userEvent.click(element.querySelector<HTMLElement>('[data-value="c"]')!);
  await settle();
  expect(field.value).toBe('Green');
  expect(document.activeElement).toBe(field);
  expect(field.getAttribute('aria-expanded')).toBe('false');
  ref.setInput('disabled', true);
  await settle();
  field.focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(field.disabled).toBe(true);
  expect(field.getAttribute('aria-expanded')).toBe('false');
  expect(changes).toEqual(['c']);
});

it('selects the active suggestion for ARIA and clears it when horizontal arrows move the caret', async () => {
  const { ref, element, field, settle } = await mount(BdsCombobox, { ...props, value: 'a' });
  const form = document.body.appendChild(document.createElement('form'));
  onTestFinished(() => form.remove());
  form.append(element);
  const changes: string[] = [];
  ref.instance.changed.subscribe((value) => changes.push(value));
  field.focus();
  await userEvent.keyboard('{ArrowDown}');

  for (const [key, cursor] of [['ArrowLeft', 1], ['ArrowRight', 3]] as const) {
    await userEvent.keyboard('{End}');
    await settle();
    const active = activeOption(field);
    expect(active?.dataset.value).toBe('c');
    expect([...element.querySelectorAll('[aria-selected="true"]')]).toEqual([active]);
    expect(new FormData(form).get('colour')).toBe('a');

    field.setSelectionRange(2, 2);
    await userEvent.keyboard(`{${key}}`);
    await settle();
    expect(field.selectionStart).toBe(cursor);
    expect(activeOption(field)).toBeNull();
    expect(element.querySelector('[aria-selected="true"]')).toBeNull();
    await userEvent.keyboard('{Enter}');
    expect(new FormData(form).get('colour')).toBe('a');
    expect(changes).toEqual([]);
  }

  await userEvent.keyboard('{End}{Enter}');
  await settle();
  expect(new FormData(form).get('colour')).toBe('c');
  expect(changes).toEqual(['c']);
});

it('ignores disabled choices and resets a standalone form synchronously without emitting', async () => {
  const { ref, element, field, settle } = await mount(BdsCombobox, { ...props, value: 'a' });
  const form = document.body.appendChild(document.createElement('form'));
  onTestFinished(() => form.remove());
  form.append(element);
  const changes: string[] = [];
  ref.instance.changed.subscribe((value) => changes.push(value));
  await userEvent.fill(field, 'Blue');
  await userEvent.keyboard('{ArrowDown}{Enter}');
  await settle();
  expect(activeOption(field)).toBeNull();
  expect([...new FormData(form)]).toEqual([['colour', 'a']]);
  element.querySelector<HTMLElement>('[data-value="b"]')!.click();
  expect(changes).toEqual([]);
  await userEvent.keyboard('{Escape}{ArrowDown}{End}{Enter}');
  await settle();
  expect([...new FormData(form)]).toEqual([['colour', 'c']]);
  form.addEventListener('reset', (event) => event.preventDefault(), { once: true });
  form.reset();
  expect(field.value).toBe('Green');
  form.reset();
  expect(field.value).toBe('Amber');
  expect([...new FormData(form)]).toEqual([['colour', 'a']]);
  expect(changes).toEqual(['c']);
});

class FormFixture {
  readonly mode = signal<'reactive' | 'template'>('reactive');
  readonly props = props;
  readonly control = new FormControl('a', { nonNullable: true });
  readonly group = new FormGroup({ colour: this.control });
  readonly model = signal<string | null>('a');
  readonly disabled = signal(false);
  readonly changes: string[] = [];
}

Component({
  selector: 'bds-test-combobox-form',
  imports: [BdsCombobox, ReactiveFormsModule, FormsModule],
  template: `@if (mode() === 'reactive') {
    <form [formGroup]="group">
      <bds-combobox label="Colour" name="colour" formControlName="colour" required
        [options]="props.options" [noResultsText]="props.noResultsText" (changed)="changes.push($event)" />
      <button type="reset">Reset</button>
    </form>
  } @else {
    <form>
      <bds-combobox label="Colour" name="colour" [(ngModel)]="model" required [disabled]="disabled()"
        [options]="props.options" [noResultsText]="props.noResultsText" (changed)="changes.push($event)" />
      <button type="reset">Reset</button>
    </form>
  }`,
})(FormFixture);

for (const mode of ['reactive', 'template'] as const) {
  it(`${mode}: validates and submits the committed value, tracks blur, and resets through the native form`, async () => {
    const { ref, element, field, settle } = await mount(FormFixture, {}, (instance) => instance.mode.set(mode));
    const fixture = ref.instance;
    const control = mode === 'reactive' ? fixture.control : getDebugNode(element.querySelector('bds-combobox')!)!.injector.get(NgModel).control;
    const form = element.querySelector('form')!;
    form.noValidate = false;
    const submits: FormData[] = [];
    form.addEventListener('submit', (event) => { event.preventDefault(); submits.push(new FormData(form)); });
    expect([...new FormData(form)]).toEqual([['colour', 'a']]);
    control.setValue('');
    await settle();
    expect(control.errors).toEqual({ required: true });
    await userEvent.fill(field, 'unknown');
    expect(control.value).toBe('');
    expect(field.validity.customError).toBe(true);
    form.requestSubmit();
    expect(submits).toEqual([]);

    await userEvent.keyboard('{Escape}{ArrowDown}{End}{Enter}');
    await settle();
    expect(control.value).toBe('c');
    expect(control.valid).toBe(true);
    expect(control.touched).toBe(false);
    form.requestSubmit();
    expect([...submits[0]]).toEqual([['colour', 'c']]);
    await userEvent.tab();
    expect(control.touched).toBe(true);
    form.reset();
    const initial = mode === 'reactive' ? 'a' : '';
    expect(field.value).toBe(mode === 'reactive' ? 'Amber' : '');
    expect([...new FormData(form)]).toEqual([['colour', initial]]);
    expect(control.touched).toBe(false);

    if (mode === 'reactive') control.disable();
    else fixture.disabled.set(true);
    await settle();
    expect(field.disabled).toBe(true);
    expect([...new FormData(form)]).toEqual([]);

    control.setValue('');
    if (mode === 'reactive') control.enable();
    else fixture.disabled.set(false);
    await settle();
    expect(field.disabled).toBe(false);
    expect(field.validity.valueMissing).toBe(true);
    expect(control.errors).toEqual({ required: true });
    expect(fixture.changes).toEqual(['c']);
  });
}
