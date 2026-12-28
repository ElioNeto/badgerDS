import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewEncapsulation, afterRenderEffect, booleanAttribute, inject, input, output, viewChild } from '@angular/core';

const lockKey = Symbol.for('badgerds.dialog.scroll-lock');
type Lock = { count: number; overflow: string; priority: string };
function lockScroll(doc: Document): () => void {
  const node = doc.documentElement;
  const data = node as unknown as Record<symbol, Lock | undefined>;
  let lock = data[lockKey];
  if (!lock) {
    lock = { count: 0, overflow: node.style.getPropertyValue('overflow'), priority: node.style.getPropertyPriority('overflow') };
    data[lockKey] = lock;
    node.style.setProperty('overflow', 'hidden');
  }
  lock.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--lock.count) return;
    if (lock.overflow) node.style.setProperty('overflow', lock.overflow, lock.priority);
    else node.style.removeProperty('overflow');
    delete data[lockKey];
  };
}

const candidates = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable=""],[contenteditable="true"]';
@Component({
  selector: 'bds-dialog', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './dialog.css',
  template: `<dialog #dialog class="bds-dialog" [attr.aria-labelledby]="labelledBy()"
    (keydown)="wrap(dialog, $event)" (cancel)="requestClose($event)" (close)="reportClose()"><ng-content /></dialog>`,
})
export class BdsDialog {
  readonly open = input(false, { transform: booleanAttribute });
  readonly modal = input(true, { transform: booleanAttribute });
  readonly labelledBy = input.required<string>();
  readonly closeRequested = output<void>();
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private unlock: (() => void) | undefined;
  private currentModal = false;
  constructor() {
    afterRenderEffect({ mixedReadWrite: () => {
      const dialog = this.dialog().nativeElement;
      const open = this.open();
      const modal = this.modal();
      if (dialog.open && (!open || modal !== this.currentModal)) { dialog.close(); this.unlock?.(); this.unlock = undefined; }
      if (open && !dialog.open) {
        this.currentModal = modal;
        if (modal) { dialog.showModal(); this.unlock = lockScroll(dialog.ownerDocument); }
        else dialog.show();
      }
    } });
    inject(DestroyRef).onDestroy(() => { const dialog = this.dialog().nativeElement; if (dialog.open) dialog.close(); this.unlock?.(); });
  }
  protected requestClose(event: Event): void { event.preventDefault(); this.closeRequested.emit(); }
  protected reportClose(): void { if (!this.dialog().nativeElement.open) { this.unlock?.(); this.unlock = undefined; } this.closed.emit(); }
  protected wrap(dialog: HTMLDialogElement, event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.defaultPrevented || !dialog.matches(':modal')) return;
    if (!(event.target instanceof Element) || event.target.closest('dialog') !== dialog) return;
    const nodes = [...dialog.querySelectorAll<HTMLElement>(candidates)].filter(node =>
      node.closest('dialog') === dialog && node.tabIndex >= 0 && !node.matches(':disabled,[inert],[inert] *,input[type="hidden"]') && node.checkVisibility({ checkVisibilityCSS: true }) && node.getClientRects().length > 0);
    nodes.sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
    if (!nodes.length) { event.preventDefault(); dialog.focus(); return; }
    const edge = event.shiftKey ? nodes[0] : nodes[nodes.length - 1];
    if (dialog.ownerDocument.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? nodes[nodes.length - 1] : nodes[0]).focus();
  }
}
