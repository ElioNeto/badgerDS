import { FakeHost } from '../fake-host';
import type { Host } from '../scenarios';

/**
 * Deliberately broken control: the dialog becomes visible but focus never moves into it, and Esc
 * closes it without returning focus. Proves `dialog-focus` and `dialog-return-focus` can fail.
 */
class BrokenDialogHost extends FakeHost {
  protected override openDialog(): void {
    this.dialogOpen = true;
  }

  protected override closeDialog(): void {
    this.dialogOpen = false;
  }
}

export function createBrokenDialogHost(): Host {
  return new BrokenDialogHost();
}
