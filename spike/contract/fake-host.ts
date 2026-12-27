import type { FormState, Host, MountOptions } from './scenarios';

/**
 * In-memory reference host that behaves like a correct implementation. It exists only so the
 * contract can test itself without a browser or an implementation.
 */
export class FakeHost implements Host {
  protected opts: MountOptions = { mode: 'react-controlled', fixture: 'form' };
  protected value = '';
  protected touched = false;
  protected submitted: Record<string, string> | null = null;
  protected active: string | null = null;
  protected dialogOpen = false;
  protected focusInDialog = false;
  protected tooltipVisible = false;

  async mount(options: MountOptions): Promise<void> {
    this.opts = options;
    this.value = '';
    this.touched = false;
    this.submitted = null;
    this.active = null;
    this.dialogOpen = false;
    this.focusInDialog = false;
    this.tooltipVisible = false;
  }

  async type(id: string, text: string): Promise<void> {
    if (id !== 'field' || this.opts.disabled) return;
    this.value += text;
    this.active = 'field';
  }

  async press(key: string, targetId?: string): Promise<void> {
    if (targetId) this.focus(targetId);
    if (key === 'Enter') {
      if (this.active === 'submit') this.doSubmit();
      else if (this.active === 'reset') this.doReset();
      else if (this.active === 'dialog-trigger') this.openDialog();
    } else if (key === 'Tab') {
      if (this.dialogOpen && this.focusInDialog) this.active = this.active === 'dialog-first' ? 'dialog-last' : 'dialog-first';
      else if (this.active === 'tooltip-before') this.focus('tooltip-trigger');
    } else if (key === 'Escape') {
      if (this.dialogOpen) this.closeDialog();
      else if (this.tooltipVisible) this.hideTooltip();
    }
  }

  async blur(id: string): Promise<void> {
    if (id === 'field') {
      this.touched = true;
      if (this.active === 'field') this.active = null;
    }
  }

  async activeElementId(): Promise<string | null> {
    return this.active;
  }

  async formState(): Promise<FormState> {
    const valid = this.value.length > 0;
    return {
      element: { value: this.value, touched: this.touched, valid, disabled: !!this.opts.disabled },
      form: { value: this.value, touched: this.touched, valid, submitted: this.submitted },
      ui: { dialogVisible: this.dialogOpen, focusInDialog: this.focusInDialog, tooltipVisible: this.tooltipVisible },
    };
  }

  protected focus(id: string): void {
    this.active = id;
    if (id === 'tooltip-trigger') this.tooltipVisible = true;
  }

  protected openDialog(): void {
    this.dialogOpen = true;
    this.focusInDialog = true;
    this.active = 'dialog-first';
  }

  protected closeDialog(): void {
    this.dialogOpen = false;
    this.focusInDialog = false;
    this.active = 'dialog-trigger';
  }

  protected hideTooltip(): void {
    this.tooltipVisible = false;
  }

  protected doSubmit(): void {
    this.submitted = this.opts.disabled ? {} : { field: this.value };
  }

  protected doReset(): void {
    this.value = '';
    this.touched = false;
  }
}

export function createFakeHost(): Host {
  return new FakeHost();
}
