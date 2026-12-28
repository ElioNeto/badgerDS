import { APP_ID, ChangeDetectionStrategy, Component, DOCUMENT, ElementRef, ViewEncapsulation, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';

let nextId = 0;
@Component({
  selector: 'bds-tooltip', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './tooltip.css',
  template: `<span #wrapper class="bds-tooltip" [attr.data-placement]="placement()"
    (focusin)="enterFocus()" (focusout)="leaveFocus($event)" (mouseenter)="enterHover()" (mouseleave)="hovered.set(false)">
    <span #trigger><ng-content /></span><span [id]="id" role="tooltip" class="bds-tooltip__bubble" [hidden]="!visible()">{{ content() }}</span>
  </span>`,
})
export class BdsTooltip {
  readonly content = input.required<string>();
  readonly placement = input<'top' | 'bottom' | 'left' | 'right'>('top');
  protected readonly id = `${inject(APP_ID)}-tooltip-${nextId++}`;
  protected readonly hovered = signal(false);
  protected readonly focused = signal(false);
  protected readonly dismissed = signal(false);
  protected readonly visible = signal(false);
  private readonly document = inject(DOCUMENT);
  private readonly wrapper = viewChild.required<ElementRef<HTMLElement>>('wrapper');
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  constructor() {
    afterNextRender(() => {
      const element = this.trigger().nativeElement.firstElementChild;
      if (!element) return;
      const old = element.getAttribute('aria-describedby');
      element.setAttribute('aria-describedby', old ? `${old} ${this.id}` : this.id);
    });
    effect(onCleanup => {
      if ((!this.focused() && !this.hovered()) || this.dismissed()) { this.visible.set(false); return; }
      const duration = getComputedStyle(this.wrapper().nativeElement).getPropertyValue('--bds-motion-duration').trim();
      const ms = duration.endsWith('ms') ? Number.parseFloat(duration) : Number.parseFloat(duration) * 1000;
      const timer = setTimeout(() => this.visible.set(true), Number.isFinite(ms) ? Math.max(0, ms) : 0);
      onCleanup(() => clearTimeout(timer));
    });
    effect(onCleanup => {
      if (!this.visible()) return;
      const dismiss = (event: KeyboardEvent) => {
        if (event.key !== 'Escape' || (!this.hovered() && (!(event.target instanceof Node) || !this.wrapper().nativeElement.contains(event.target)))) return;
        event.preventDefault(); event.stopPropagation(); this.dismissed.set(true);
      };
      this.document.addEventListener('keydown', dismiss, true);
      onCleanup(() => this.document.removeEventListener('keydown', dismiss, true));
    });
  }
  protected enterFocus(): void { this.dismissed.set(false); this.focused.set(true); }
  protected leaveFocus(event: FocusEvent): void { if (!this.wrapper().nativeElement.contains(event.relatedTarget as Node | null)) this.focused.set(false); }
  protected enterHover(): void { this.dismissed.set(false); this.hovered.set(true); }
}
