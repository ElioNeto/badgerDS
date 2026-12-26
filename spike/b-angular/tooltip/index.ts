import { DOCUMENT } from '@angular/common';
import { Component, effect, ElementRef, inject, input, signal, viewChild, type AfterViewInit } from '@angular/core';

let nextTooltipId = 0;

@Component({
  selector: 'bds-tooltip',
  standalone: true,
  host: {
    '(focusin)': 'visible.set(true)',
    '(focusout)': 'visible.set(false)',
    '(mouseenter)': 'visible.set(true)',
    '(mouseleave)': 'visible.set(false)',
  },
  template: `
    <span #triggerSlot><ng-content /></span>
    <span class="bubble" [id]="id" role="tooltip" [hidden]="!visible()">{{ content() }}</span>
  `,
  styles: `
    :host { position: relative; display: inline-block; }
    .bubble {
      position: absolute;
      top: 100%;
      left: 0;
      z-index: 1;
      padding: 0.25rem 0.5rem;
      white-space: nowrap;
      color: var(--bds-color-text, CanvasText);
      background: var(--bds-color-surface, Canvas);
      border: 1px solid var(--bds-color-border, GrayText);
      border-radius: var(--bds-radius, 4px);
    }
    .bubble[hidden] { display: none; }
  `,
})
export class BdsTooltip implements AfterViewInit {
  readonly content = input.required<string>();
  protected readonly visible = signal(false);
  protected readonly id = `bds-tooltip-${++nextTooltipId}`;
  private readonly document = inject(DOCUMENT);
  private readonly triggerSlot = viewChild.required<ElementRef<HTMLElement>>('triggerSlot');

  constructor() {
    effect((onCleanup) => {
      if (!this.visible()) return;
      const dismiss = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        this.visible.set(false);
      };
      this.document.addEventListener('keydown', dismiss, true);
      onCleanup(() => this.document.removeEventListener('keydown', dismiss, true));
    });
  }

  ngAfterViewInit(): void {
    const trigger = this.triggerSlot().nativeElement.firstElementChild;
    if (!trigger) return;
    const description = trigger.getAttribute('aria-describedby');
    trigger.setAttribute('aria-describedby', description ? `${description} ${this.id}` : this.id);
  }
}
