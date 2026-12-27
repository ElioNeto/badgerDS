// Provisional consumer surface, to be aligned with the spike packages in Tasks 6 and 7: the
// implementation package must export `Input`, `Dialog` and `Tooltip` React components. `Input`
// renders the element with id `field` and exposes `value`, `touched`, `disabled` and `validity`.
import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { FormModelState, MountOptions } from '../contract/scenarios';
import type { Mounted } from '../contract/browser-host';
import { Dialog, Input, Tooltip } from './impl';

type Store = FormModelState;

function FormFixture({ options, store }: { options: MountOptions; store: Store }) {
  const controlled = options.mode === 'react-controlled';
  const [value, setValue] = useState('');
  const sync = (next: string) => {
    store.value = next;
    store.valid = next.length > 0;
  };
  const onChange = (e: { target: { value: string } }) => {
    sync(e.target.value);
    if (controlled) setValue(e.target.value);
  };
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    store.submitted = Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)]));
  };
  const onReset = () => {
    sync('');
    store.touched = false;
    if (controlled) setValue('');
  };
  return (
    <form id="form" onSubmit={onSubmit} onReset={onReset}>
      <Input
        id="field"
        name="field"
        required
        disabled={options.disabled}
        {...(controlled ? { value } : { defaultValue: '' })}
        onChange={onChange}
        onBlur={() => {
          store.touched = true;
        }}
      />
      <button id="submit" type="submit">
        submit
      </button>
      <button id="reset" type="reset">
        reset
      </button>
    </form>
  );
}

function DialogFixture() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button id="dialog-trigger" type="button" onClick={() => setOpen(true)}>
        open
      </button>
      <Dialog open={open} onClose={() => setOpen(false)}>
        <button id="dialog-first" type="button">
          first
        </button>
        <button id="dialog-last" type="button">
          last
        </button>
      </Dialog>
    </>
  );
}

function TooltipFixture() {
  return (
    <>
      <button id="tooltip-before" type="button">
        before
      </button>
      <Tooltip content="hint">
        <button id="tooltip-trigger" type="button">
          trigger
        </button>
      </Tooltip>
    </>
  );
}

export async function mountHarness(options: MountOptions, container: HTMLElement): Promise<Mounted> {
  const store: Store = { value: '', touched: false, valid: false, submitted: null };
  const root = createRoot(container);
  const tree =
    options.fixture === 'form' ? <FormFixture options={options} store={store} /> : options.fixture === 'dialog' ? <DialogFixture /> : <TooltipFixture />;
  // Synchronous initial render: the fixture is committed when mount returns, no timer involved.
  flushSync(() => root.render(tree));
  return {
    form: () => store,
    unmount: () => root.unmount(),
  };
}
