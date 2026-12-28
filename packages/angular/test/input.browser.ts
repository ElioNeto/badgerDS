import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { Component, createComponent, signal } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsInput } from '@teamcode/badgerds-angular';
import { runScenario, type Scenario } from '@teamcode/badgerds-contract';
import { contract } from '@teamcode/badgerds-contract/components/input';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { formModes, inputAdapter, inputFormAdapter } from './adapter';
import { expectNoViolations } from './axe';

async function checkScenarioAccessibility(adapter: ReturnType<typeof inputAdapter | typeof inputFormAdapter>, scenario: Scenario) {
  const handle = await adapter.mount(scenario.props);
  try {
    for (const step of scenario.steps) await adapter.act(step);
    await expectNoViolations(adapter.container!, { theme: 'dark' });
  } finally {
    await handle.unmount();
  }
}

describe('input contract in Angular', () => {
  beforeEach(() => {
    const descriptions = document.body.appendChild(document.createElement('div'));
    onTestFinished(() => descriptions.remove());
    for (const [id, text] of [['input-hint', 'Short title'], ['input-error', 'Review title'], ['input-count', '0 characters']]) {
      const hint = descriptions.appendChild(document.createElement('p'));
      hint.id = id;
      hint.textContent = text;
    }
  });
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(inputAdapter(), scenario)).diffs).toEqual([]);
    });
    it(`axe: ${scenario.name}`, () => checkScenarioAccessibility(inputAdapter(), scenario));
  }
  for (const mode of formModes) {
    for (const scenario of contract.formScenarios!) {
      it(`${mode}: ${scenario.name}`, async () => {
        expect((await runScenario(inputFormAdapter(mode), scenario)).diffs).toEqual([]);
      });
    }
  }
  for (const scenario of contract.formScenarios!) {
    it(`axe in a form: ${scenario.name}`, () => checkScenarioAccessibility(inputFormAdapter('reactive'), scenario));
  }
});

class CountedTitle {
  readonly text = signal('');
  readonly announcement = signal('');
}
Component({
  selector: 'bds-test-counted-title',
  imports: [BdsInput],
  template: `<bds-input label="Title" describedBy="input-error input-count" invalid
    (changed)="text.set($event)" (focusout)="announcement.set(text().length + ' characters')" />
    <p id="input-error">Review title</p><p id="input-count">{{ text().length }} characters</p>
    <span role="status">{{ announcement() }}</span>`,
})(CountedTitle);

it('associates the error and count with the field and lets the consumer announce the count on blur', async () => {
  const app = await createApplication();
  const host = document.body.appendChild(document.createElement('bds-test-counted-title'));
  onTestFinished(() => { app.destroy(); host.remove(); });
  const ref = createComponent(CountedTitle, { environmentInjector: app.injector, hostElement: host });
  app.attachView(ref.hostView);
  app.tick();
  const field = page.getByRole('textbox', { name: 'Title' });
  const status = host.querySelector('[role=status]')!;
  const mutations: MutationRecord[] = [];
  const observer = new MutationObserver((records) => mutations.push(...records));
  observer.observe(status, { subtree: true, characterData: true, childList: true });
  onTestFinished(() => observer.disconnect());
  await expect.element(field).toHaveAccessibleDescription('Review title 0 characters');
  await userEvent.tab();
  expect(focusRing(host.querySelector('input')!)).toEqual({ drawn: true, inset: false, inRoom: true });
  await userEvent.keyboard('abc');
  await expect.element(field).toHaveAccessibleDescription('Review title 3 characters');
  expect(mutations).toHaveLength(0);
  await userEvent.tab();
  await expect.element(page.getByRole('status')).toHaveTextContent('3 characters');
  expect(mutations).toHaveLength(1);
  await expectNoViolations(host, { theme: 'dark' });
});

for (const mode of formModes) {
  it(`${mode}: a required read-only field stays valid; changing constraints revalidates the model`, async () => {
    const adapter = inputFormAdapter(mode);
    const handle = await adapter.mount({ label: 'Title', name: 'title', value: '', required: true, readOnly: true });
    onTestFinished(() => handle.unmount());
    expect(adapter.control.errors).toBeNull();
    expect(adapter.form.checkValidity()).toBe(true);
    await adapter.act({ kind: 'setProps', props: { readOnly: false } });
    expect(adapter.control.errors).toEqual({ required: true });
    await adapter.act({ kind: 'setProps', props: { type: 'email' } });
    adapter.control.setValue('bad');
    expect(adapter.control.errors).toEqual({ email: true });
    await adapter.act({ kind: 'setProps', props: { type: 'text' } });
    expect(adapter.control.valid).toBe(true);
    expect(adapter.form.checkValidity()).toBe(true);
    expect(adapter.observe().events).toEqual([]);
  });
}

it('standalone: native reset restores the input value supplied by its owner', async () => {
  const adapter = inputAdapter();
  const handle = await adapter.mount({ label: 'Title', value: 'Initial', name: 'title' });
  const form = document.body.appendChild(document.createElement('form'));
  onTestFinished(() => { handle.unmount(); form.remove(); });
  form.append(adapter.container!);
  await userEvent.fill(form.querySelector('input')!, 'Edited');
  expect(new FormData(form).get('title')).toBe('Edited');
  const beforeReset = adapter.observe().events;
  form.reset();
  expect(new FormData(form).get('title')).toBe('Initial');
  expect(adapter.observe().events).toEqual(beforeReset);
});

for (const mode of formModes) {
  it(`${mode}: password writes and edits keep the value out of the DOM attributes`, async () => {
    const adapter = inputFormAdapter(mode);
    const handle = await adapter.mount({ label: 'Password', type: 'password', name: 'entry', value: 'initial' });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLInputElement;
    expect(field.value).toBe('initial');
    expect(field.hasAttribute('value')).toBe(false);
    adapter.control.setValue('written');
    expect(field.value).toBe('written');
    expect(field.hasAttribute('value')).toBe(false);
    await userEvent.fill(field, 'edited');
    expect(adapter.control.value).toBe('edited');
    expect(field.hasAttribute('value')).toBe(false);
    const reset = adapter.form.appendChild(document.createElement('button'));
    reset.type = 'reset';
    await userEvent.click(reset);
    expect(field.value).toBe(mode === 'reactive' ? 'initial' : '');
    expect(adapter.control.pristine).toBe(true);
    expect(adapter.control.untouched).toBe(true);
    expect(field.hasAttribute('value')).toBe(false);
    await userEvent.fill(field, 'edited-again');
    adapter.form.addEventListener('reset', event => event.stopPropagation(), { once: true });
    adapter.form.reset();
    expect(new FormData(adapter.form).get('entry')).toBe(mode === 'reactive' ? 'initial' : '');
    expect(field.hasAttribute('value')).toBe(false);
  });

  it(`${mode}: switching from email back to text reapplies the unsanitized model value`, async () => {
    const adapter = inputFormAdapter(mode);
    const ownerValue = '  mail@example.test  ';
    const handle = await adapter.mount({ label: 'Email', type: 'text', name: 'entry', value: ownerValue });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLInputElement;
    await adapter.act({ kind: 'setProps', props: { type: 'email' } });
    expect(field.value).toBe('mail@example.test');
    expect(adapter.control.value).toBe(ownerValue);
    await adapter.act({ kind: 'setProps', props: { type: 'text' } });
    expect(field.value).toBe(ownerValue);
    expect(adapter.observe().events).toEqual([]);
  });
}

it('template-driven: a reset button clears the model, while resetForm can explicitly restore a value', async () => {
  const adapter = inputFormAdapter('template');
  const handle = await adapter.mount({ label: 'Title', value: 'Initial', name: 'entry' });
  onTestFinished(() => handle.unmount());
  const field = adapter.locate('root') as HTMLInputElement;
  const reset = adapter.form.appendChild(document.createElement('button'));
  reset.type = 'reset';
  await userEvent.fill(field, 'edited');
  await userEvent.click(reset);
  expect(adapter.control.value).toBeNull();
  expect(new FormData(adapter.form).get('entry')).toBe('');
  expect(adapter.control.pristine && adapter.control.untouched).toBe(true);
  adapter.ngForm.resetForm({ entry: 'Restored' });
  expect(field.value).toBe('Restored');
  expect(adapter.control.value).toBe('Restored');
});

it('standalone: an explicit owner value survives email sanitization, while an unbound field keeps its native edit', async () => {
  const ownerValue = '  mail@example.test  ';
  for (const initial of [{ value: ownerValue }, {}]) {
    const adapter = inputAdapter();
    const handle = await adapter.mount({ label: 'Email', ...initial });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLInputElement;
    if (!('value' in initial)) await userEvent.fill(field, ownerValue);
    await adapter.act({ kind: 'setProps', props: { type: 'email' } });
    expect(field.value).toBe(ownerValue.trim());
    await adapter.act({ kind: 'setProps', props: { type: 'text' } });
    expect(field.value).toBe('value' in initial ? ownerValue : ownerValue.trim());
  }
});

it('standalone: resetting a password restores the owner value without reflecting it into HTML', async () => {
  const adapter = inputAdapter();
  const handle = await adapter.mount({ label: 'Password', type: 'password', value: 'original', name: 'entry' });
  const form = document.body.appendChild(document.createElement('form'));
  onTestFinished(() => { handle.unmount(); form.remove(); });
  form.append(adapter.container!);
  const field = form.querySelector('input')!;
  expect(field.hasAttribute('value')).toBe(false);
  await userEvent.fill(field, 'replacement');
  form.addEventListener('reset', event => event.preventDefault(), { once: true });
  form.reset();
  expect(field.value).toBe('replacement');
  form.reset();
  expect([...new FormData(form)]).toEqual([['entry', 'original']]);
  expect(field.value).toBe('original');
  expect(field.hasAttribute('value')).toBe(false);
  await userEvent.fill(field, 'second-edit');
  form.addEventListener('reset', event => event.stopPropagation(), { once: true });
  form.reset();
  expect([...new FormData(form)]).toEqual([['entry', 'original']]);
  expect(field.hasAttribute('value')).toBe(false);
});

for (const initialType of ['password', 'text'] as const) {
  it(`standalone: editing then toggling from ${initialType} keeps the private live value, focus and reset default`, async () => {
    const adapter = inputAdapter();
    const handle = await adapter.mount({ label: 'Entry', name: 'entry', type: initialType, value: 'initial-secret' });
    const form = document.body.appendChild(document.createElement('form'));
    onTestFinished(() => { handle.unmount(); form.remove(); });
    form.append(adapter.container!);
    const field = form.querySelector('input')!;
    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver(records => mutations.push(...records));
    observer.observe(field, { attributes: true, attributeFilter: ['value'] });
    onTestFinished(() => observer.disconnect());
    await userEvent.fill(field, 'edited-secret');
    for (const type of [initialType === 'password' ? 'text' : 'password', initialType]) {
      await adapter.act({ kind: 'setProps', props: { type } });
      expect(form.querySelector('input')).toBe(field);
      expect(document.activeElement).toBe(field);
      expect(field.type).toBe(type);
      expect(field.value).toBe('edited-secret');
      expect([...new FormData(form)]).toEqual([['entry', 'edited-secret']]);
      expect(field.hasAttribute('value')).toBe(false);
    }
    form.reset();
    expect(field.value).toBe('initial-secret');
    expect([...new FormData(form)]).toEqual([['entry', 'initial-secret']]);
    expect([...mutations, ...observer.takeRecords()]).toEqual([]);
    expect(adapter.observe().events.map(event => event.detail)).toEqual(['edited-secret']);
  });
}

it('native submit blocks an invalid email and submits once corrected', async () => {
  const adapter = inputFormAdapter('reactive');
  const handle = await adapter.mount({ label: 'Email', type: 'email', required: true, name: 'entry' });
  onTestFinished(() => handle.unmount());
  adapter.form.noValidate = false;
  const field = adapter.locate('root') as HTMLInputElement;
  const submit = adapter.form.appendChild(document.createElement('button'));
  submit.type = 'submit';
  await userEvent.click(submit);
  expect(field.validity.valueMissing).toBe(true);
  expect(adapter.observe().form?.submitted).toBeNull();
  await userEvent.fill(field, 'bad');
  await userEvent.click(submit);
  expect(field.validity.typeMismatch).toBe(true);
  expect(adapter.observe().form?.submitted).toBeNull();
  await userEvent.fill(field, 'mail@example.test');
  await userEvent.click(submit);
  expect(adapter.observe().form?.submitted).toEqual([['entry', 'mail@example.test']]);
});
