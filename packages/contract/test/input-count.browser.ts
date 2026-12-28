import '@angular/compiler';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { inputFormAdapter as angularForm } from '../../angular/test/adapter';
import { ReactAdapter } from '../../react/test/adapter';
import { Input } from '../../react/src/input/Input';
import { contract } from '../src/components/input.contract';

// The count is consumer content. Drive it from the public React callbacks or Angular control
// notifications, so a lost change/blur or a premature touch changes what this suite observes.
function countDescription(container: HTMLElement) {
  const count = container.appendChild(document.createElement('span'));
  count.id = 'input-count';
  count.textContent = '0 characters';
  const status = container.appendChild(document.createElement('span'));
  status.setAttribute('role', 'status');
  return {
    count, status,
    change(text: string) { count.textContent = `${text.length} characters`; },
    announce() { status.textContent = count.textContent; },
  };
}

type Counter = ReturnType<typeof countDescription>;

async function mountReact(counter: Counter) {
  // Let this consumer receive onChanged directly instead of the scenario event recorder.
  const adapter = new ReactAdapter(Input, { ...contract, events: [] }, { parts: { root: 'input' } });
  const handle = await adapter.mount({
    label: 'Title', describedBy: counter.count.id, onChanged: counter.change, onBlur: counter.announce,
  });
  return { input: adapter.locate('root') as HTMLInputElement, unmount: handle.unmount };
}

async function mountAngular(counter: Counter) {
  const adapter = angularForm('reactive');
  const handle = await adapter.mount({ label: 'Title', name: 'title', value: '', describedBy: counter.count.id });
  const value = adapter.control.valueChanges.subscribe((text: string) => counter.change(text));
  const form = adapter.form;
  const announceTouched = () => { if (adapter.control.touched) counter.announce(); };
  form.addEventListener('focusout', announceTouched);
  return {
    input: adapter.locate('root') as HTMLInputElement,
    async unmount() {
      value.unsubscribe();
      form.removeEventListener('focusout', announceTouched);
      await handle.unmount();
    },
  };
}

for (const [name, mount] of [['React', mountReact], ['Angular', mountAngular]] as const) {
  it(`${name}: the count is available as a description during editing and announced once on blur`, async () => {
    const container = document.body.appendChild(document.createElement('div'));
    const counter = countDescription(container);
    const messages: string[] = [];
    const observer = new MutationObserver(() => messages.push(counter.status.textContent ?? ''));
    try {
      const { input, unmount } = await mount(counter);
      try {
        const textbox = page.elementLocator(input);
        await expect.element(textbox).toHaveAccessibleDescription('0 characters');
        expect(input.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
        expect(counter.count.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
        observer.observe(counter.status, { subtree: true, childList: true, characterData: true });
        input.focus();
        for (const [key, length] of [['a', 1], ['b', 2], ['c', 3]] as const) {
          await userEvent.keyboard(key);
          await expect.element(textbox).toHaveAccessibleDescription(`${length} characters`);
          expect(messages).toEqual([]);
        }
        await userEvent.tab();
        expect(document.activeElement).not.toBe(input);
        await expect.poll(() => messages).toEqual(['3 characters']);
        input.focus();
        await userEvent.keyboard('d');
        await expect.element(textbox).toHaveAccessibleDescription('4 characters');
        expect(messages).toEqual(['3 characters']);
        await userEvent.tab();
        await expect.poll(() => messages).toEqual(['3 characters', '4 characters']);
      } finally {
        await unmount();
      }
    } finally {
      observer.disconnect();
      container.remove();
    }
  });
}
