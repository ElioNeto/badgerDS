import { ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, booleanAttribute, computed, effect, inject, input, output, signal } from '@angular/core';

export interface Toast { id: string; message: string; durationMs?: number | null; actionLabel?: string }

@Component({
  selector: 'bds-toast-item', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' },
  template: `<div class="bds-toast" (mouseenter)="hovered.set(true)" (mouseleave)="hovered.set(false)"
    (focusin)="focused.set(true)" (focusout)="leave($event)">
    <span>{{ toast().message }}</span>
    @if (toast().actionLabel) {
      <span class="bds-focus-room"><button type="button" class="bds-focus" (click)="actionTriggered.emit(toast().id)">{{ toast().actionLabel }}</button></span>
    }
  </div>`,
})
class ToastItem {
  readonly toast = input.required<Toast>();
  readonly dismissed = output<string>();
  readonly actionTriggered = output<string>();
  readonly autoDismiss = input(false);
  protected readonly hovered = signal(false);
  protected readonly focused = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly timerProps = computed(() => {
    const { id, message, durationMs } = this.toast();
    return { id, message, durationMs };
  }, { equal: (a, b) => a.id === b.id && a.message === b.message && a.durationMs === b.durationMs });
  constructor() {
    effect(onCleanup => {
      const toast = this.timerProps();
      if (this.hovered() || this.focused() || !this.autoDismiss() || toast.durationMs === null) return;
      const token = getComputedStyle(this.host.nativeElement).getPropertyValue('--toast-min-duration').trim();
      const parsed = Number.parseFloat(token);
      const ms = token.endsWith('ms') ? parsed : parsed * 1000;
      const minimum = Number.isFinite(ms) && ms > 0 ? ms : 5000;
      const requested = Number.isFinite(toast.durationMs) ? toast.durationMs! : minimum;
      const timer = setTimeout(() => this.dismissed.emit(toast.id), Math.min(2147483647, Math.max(minimum, requested)));
      onCleanup(() => clearTimeout(timer));
    });
  }
  protected leave(event: FocusEvent): void {
    if (!this.host.nativeElement.contains(event.relatedTarget as Node | null)) this.focused.set(false);
  }
}

@Component({
  selector: 'bds-toast-region', imports: [ToastItem], changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None, host: { style: 'display: contents' }, styleUrl: './toast.css',
  template: `<div class="bds-toast-region" [attr.aria-live]="politeness()" aria-relevant="additions" aria-atomic="false">
    @for (toast of toasts(); track toast.id) {
      <bds-toast-item [toast]="toast" [autoDismiss]="autoDismiss()" (dismissed)="dismissed.emit($event)" (actionTriggered)="actionTriggered.emit($event)" />
    }
  </div>`,
})
export class BdsToastRegion {
  readonly toasts = input.required<readonly Toast[]>();
  readonly politeness = input<'polite' | 'assertive'>('polite');
  readonly autoDismiss = input(false, { transform: booleanAttribute });
  readonly dismissed = output<string>();
  readonly actionTriggered = output<string>();
}
