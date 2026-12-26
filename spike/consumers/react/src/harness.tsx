// Provisional consumer surface, to be aligned with the spike packages in Tasks 6 and 7: the
// implementation package must export `Input`, `Dialog` and `Tooltip` React components. `Input`
// renders the element with id `field` and exposes `value`, `touched`, `disabled` and `validity`.
import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { FormModelState, MountOptions } from '../contract/scenarios';
import type { Mounted } from '../contract/browser-host';
import { Dialog, Input, Tooltip } from './impl';

type Store = FormModelState & { dialogOpen: boolean; tooltipVisible: boolean };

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

function DialogFixture({ store }: { store: Store }) {
  const [open, setOpen] = useState(false);
  const set = (next: boolean) => {
    store.dialogOpen = next;
    setOpen(next);
  };
  return (
    <>
      <button id="dialog-trigger" type="button" onClick={() => set(true)}>
        open
      </button>
      <Dialog open={open} onClose={() => set(false)}>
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

function TooltipFixture({ store }: { store: Store }) {
  return (
    <>
      <button id="tooltip-before" type="button">
        before
      </button>
      <Tooltip content="hint" onVisibleChange={(v: boolean) => (store.tooltipVisible = v)}>
        <button id="tooltip-trigger" type="button">
          trigger
        </button>
      </Tooltip>
    </>
  );
}

export async function mountHarness(options: MountOptions, container: HTMLElement): Promise<Mounted> {
  const store: Store = { value: '', touched: false, valid: false, submitted: null, dialogOpen: false, tooltipVisible: false };
  const root = createRoot(container);
  const tree =
    options.fixture === 'form' ? <FormFixture options={options} store={store} /> : options.fixture === 'dialog' ? <DialogFixture store={store} /> : <TooltipFixture store={store} />;
  root.render(tree);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return {
    form: () => store,
    ui: () => ({ dialogOpen: store.dialogOpen, tooltipVisible: store.tooltipVisible }),
    unmount: () => root.unmount(),
  };
}
