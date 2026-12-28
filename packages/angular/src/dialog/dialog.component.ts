import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewEncapsulation, afterRenderEffect, booleanAttribute, inject, input, output, viewChild } from '@angular/core';

const lockKey = Symbol.for('badgerds.dialog.scroll-lock');
type Lock = { count: number; overflow: string; priority: string };
class ScrollLease {
  private readonly node: HTMLElement;
  private readonly data: Record<symbol, Lock | undefined>;
  private readonly state: Lock;
  private released = false;
  constructor(doc: Document) {
    this.node = doc.documentElement;
    this.data = this.node as unknown as Record<symbol, Lock | undefined>;
    this.state = this.data[lockKey] ?? {
      count: 0,
      overflow: this.node.style.getPropertyValue('overflow'),
      priority: this.node.style.getPropertyPriority('overflow'),
    };
    if (this.state.count === 0) {
      this.data[lockKey] = this.state;
      this.node.style.setProperty('overflow', 'hidden');
    }
    this.state.count++;
  }
  release(): void {
    if (this.released) return;
    this.released = true;
    this.state.count--;
    if (this.state.count !== 0) return;
    const { overflow, priority } = this.state;
    if (overflow) this.node.style.setProperty('overflow', overflow, priority);
    else this.node.style.removeProperty('overflow');
    delete this.data[lockKey];
  }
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
  private lease: ScrollLease | undefined;
  private currentModal = false;
  constructor() {
    afterRenderEffect({ mixedReadWrite: () => {
      const dialog = this.dialog().nativeElement;
      const open = this.open();
      const modal = this.modal();
      if (dialog.open && (!open || modal !== this.currentModal)) { dialog.close(); this.lease?.release(); this.lease = undefined; }
      if (open && !dialog.open) {
        this.currentModal = modal;
        if (modal) { dialog.showModal(); this.lease = new ScrollLease(dialog.ownerDocument); }
        else dialog.show();
      }
    } });
    inject(DestroyRef).onDestroy(() => { const dialog = this.dialog().nativeElement; if (dialog.open) { dialog.close(); } this.lease?.release(); });
  }
  protected requestClose(event: Event): void { event.preventDefault(); this.closeRequested.emit(); }
  protected reportClose(): void { if (!this.dialog().nativeElement.open) { this.lease?.release(); this.lease = undefined; } this.closed.emit(); }
  protected wrap(dialog: HTMLDialogElement, event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.defaultPrevented || !dialog.matches(':modal')) return;
    if (!(event.target instanceof Element) || event.target.closest('dialog') !== dialog) return;
    const nodes = [...dialog.querySelectorAll<HTMLElement>(candidates)].filter(node =>
      node.closest('dialog') === dialog && node.tabIndex >= 0 && !node.matches(':disabled,[inert],[inert] *,input[type="hidden"]') && node.checkVisibility({ checkVisibilityCSS: true }) && node.getClientRects().length > 0);
    nodes.sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
    if (!nodes.length) { event.preventDefault(); dialog.focus(); return; }
    const edge = event.shiftKey ? nodes[0] : nodes.at(-1);
    if (dialog.ownerDocument.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? nodes.at(-1)! : nodes[0]).focus();
  }
}
