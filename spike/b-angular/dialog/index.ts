import { afterRenderEffect, booleanAttribute, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { tabStops, wrapTarget } from './tab-order';

@Component({
  selector: 'bds-dialog',
  standalone: true,
  template: `
    <dialog #dialog (keydown)="wrapTab(dialog, $event)" (close)="reportClose(dialog)"><ng-content /></dialog>
  `,
  styles: `
    dialog {
      color: var(--bds-color-text, CanvasText);
      background: var(--bds-color-surface, Canvas);
      border: 1px solid var(--bds-color-border, GrayText);
      border-radius: var(--bds-radius, 4px);
    }
    dialog::backdrop {
      background: var(--bds-color-backdrop, color-mix(in srgb, CanvasText 40%, transparent));
    }
  `,
})
export class BdsDialog {
  readonly open = input(false, { transform: booleanAttribute });
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterRenderEffect({
      mixedReadWrite: () => {
        const dialog = this.dialog().nativeElement;
        if (this.open() === dialog.open) return;
        if (this.open()) dialog.showModal();
        else dialog.close();
      },
    });
  }

  protected reportClose(dialog: HTMLDialogElement): void {
    if (!dialog.open) this.closed.emit();
  }

  protected wrapTab(dialog: HTMLDialogElement, event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const active = dialog.ownerDocument.activeElement;
    const target = wrapTarget(tabStops(dialog), active instanceof HTMLElement ? active : null, event.shiftKey);
    if (!target) return;
    event.preventDefault();
    target.focus();
  }
}
