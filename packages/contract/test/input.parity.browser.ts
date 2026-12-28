import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { inputAdapter as angularInput, inputFormAdapter as angularForm } from '../../angular/test/adapter';
import angularCss from '../../angular/src/input/input.css?raw';
import { inputAdapter as reactInput, inputFormAdapter as reactForm } from '../../react/test/adapter';
import reactCss from '../../react/src/input/input.css?raw';
import { contract } from '../src/components/input.contract';
import { runParity } from '../src/parity';

const bindings = {
  'React controlled': () => reactForm('controlled'),
  'React uncontrolled': () => reactForm('uncontrolled'),
  'Angular reactive': () => angularForm('reactive'),
  'Angular template': () => angularForm('template'),
};

describe('input parity', () => {
  // aria-describedby references content owned by the consumer, outside the mounted input.
  let descriptions: HTMLElement;
  beforeEach(() => {
    descriptions = document.body.appendChild(document.createElement('div'));
    for (const [id, text] of Object.entries({
      'input-hint': 'Use a short title.',
      'input-error': 'A title is required.',
      'input-count': '0 characters',
    })) {
      const description = descriptions.appendChild(document.createElement('span'));
      description.id = id;
      description.textContent = text;
    }
  });
  afterEach(() => descriptions.remove());

  it('meets the plain scenarios in both frameworks', async () => {
    expect(await runParity(contract, { react: reactInput(), angular: angularInput() })).toEqual([]);
  });

  it('agrees on form value, validation, submit, reset, disabled and touched across all four bindings', async () => {
    const adapters = Object.fromEntries(Object.entries(bindings).map(([name, create]) => [name, create()]));
    expect(await runParity(contract, adapters, { scenarios: contract.formScenarios })).toEqual([]);
  });

  it('ships the same input stylesheet in both packages', () => {
    expect(angularCss).toBe(reactCss);
  });

  for (const [binding, create] of Object.entries(bindings)) {
    it(`${binding}: all input types expose the same stable form controls and one submitted entry`, async () => {
      const adapter = create();
      const handle = await adapter.mount({ label: 'Entry', name: 'entry', value: 'private@example.test' });
      try {
        const input = adapter.locate('root') as HTMLInputElement;
        const form = input.form!;
        const marker = form.elements.item(1);
        expect(marker?.localName).toBe('bds-input-reset');
        expect(marker?.hasAttribute('hidden')).toBe(true);
        expect(marker?.hasAttribute('name')).toBe(false);
        for (const type of ['email', 'password', 'text', 'search', 'tel', 'url']) {
          await adapter.act({ kind: 'setProps', props: { type } });
          expect(Array.from(form.elements)).toEqual([input, marker]);
          expect(form.elements.namedItem('entry')).toBe(input);
          expect(form.outerHTML).not.toContain('private@example.test');
          expect([...new FormData(form)]).toEqual([['entry', 'private@example.test']]);
        }
      } finally {
        await handle.unmount();
      }
    });
  }

  for (const [binding, create] of Object.entries(bindings)) {
    it(`${binding}: native validation blocks submit until the required email is valid`, async () => {
      const adapter = create();
      const handle = await adapter.mount({ label: 'Email', name: 'email', type: 'email', required: true, value: '' });
      try {
        const input = adapter.locate('root') as HTMLInputElement;
        const form = input.form!;
        // The shared scenario fixtures allow invalid submissions so they can inspect FormData.
        form.noValidate = false;
        const button = form.appendChild(document.createElement('button'));
        button.type = 'submit';
        button.textContent = 'Send';
        const submit = page.elementLocator(button);
        const field = page.elementLocator(input);
        const invalid = vi.fn();
        const submissions: FormData[] = [];
        input.addEventListener('invalid', invalid);
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          submissions.push(new FormData(form));
        });

        expect(input.validity.valueMissing).toBe(true);
        await submit.click();
        expect(invalid).toHaveBeenCalledTimes(1);
        expect(submissions).toHaveLength(0);

        await field.fill('incomplete');
        expect(input.validity.typeMismatch).toBe(true);
        await submit.click();
        expect(invalid).toHaveBeenCalledTimes(2);
        expect(submissions).toHaveLength(0);

        await field.fill('a@b.test');
        expect(input.validity.valid).toBe(true);
        await submit.click();
        expect(invalid).toHaveBeenCalledTimes(2);
        expect(submissions.map((data) => [...data])).toEqual([[['email', 'a@b.test']]]);
      } finally {
        await handle.unmount();
      }
    });

    it(`${binding}: the textbox exposes its label and follows changes to the hint and error`, async () => {
      const adapter = create();
      const handle = await adapter.mount({ label: 'Title', name: 'title', value: '', describedBy: 'input-hint' });
      try {
        const input = page.elementLocator(adapter.locate('root')!);
        await expect.element(input).toHaveAccessibleName('Title');
        await expect.element(input).toHaveAccessibleDescription('Use a short title.');
        await expect.element(input).not.toHaveAttribute('aria-invalid');

        await adapter.act({ kind: 'setProps', props: { invalid: true, describedBy: 'input-hint input-error' } });
        await expect.element(input).toHaveAccessibleDescription('Use a short title. A title is required.');
        await expect.element(input).toHaveAttribute('aria-invalid', 'true');

        await adapter.act({ kind: 'setProps', props: { invalid: false, describedBy: 'input-hint' } });
        await expect.element(input).toHaveAccessibleDescription('Use a short title.');
        await expect.element(input).not.toHaveAttribute('aria-invalid');
      } finally {
        await handle.unmount();
      }
    });
  }
});
