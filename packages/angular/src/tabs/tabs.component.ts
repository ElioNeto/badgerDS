import { APP_ID, ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, computed, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';

export interface TabItem { value: string; label: string; content: string }
let nextId = 0;

@Component({
  selector: 'bds-tabs', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './tabs.css',
  template: `<div class="bds-tabs">
    <div #list role="tablist" [attr.aria-label]="label()" (focusout)="leave($event)">
      @for (tab of tabs(); track tab.value; let index = $index) {
        <span class="bds-focus-room"><button type="button" role="tab" class="bds-tabs__tab bds-focus"
          [id]="id + '-tab-' + index" [attr.aria-controls]="id + '-panel-' + index"
          [attr.aria-selected]="tab.value === current()" [attr.tabindex]="(focused() ?? current()) === tab.value ? 0 : -1"
          (focus)="focused.set(tab.value)" (keydown)="keyDown($event, index)" (click)="choose(tab.value)">{{ tab.label }}</button></span>
      }
    </div>
    @for (tab of tabs(); track tab.value; let index = $index) {
      <div role="tabpanel" [id]="id + '-panel-' + index" [attr.aria-labelledby]="id + '-tab-' + index"
        [hidden]="tab.value !== current()" tabindex="0">{{ tab.content }}</div>
    }
  </div>`,
})
export class BdsTabs {
  readonly label = input.required<string>();
  readonly tabs = input.required<readonly TabItem[]>();
  readonly value = input<string>();
  readonly activation = input<'automatic' | 'manual'>('automatic');
  readonly changed = output<string>();
  protected readonly id = `${inject(APP_ID)}-tabs-${nextId++}`;
  protected readonly focused = signal<string | null>(null);
  private readonly list = viewChild<ElementRef<HTMLDivElement>>('list');
  private readonly selected = linkedSignal(() => this.value() ?? this.tabs()[0]?.value ?? '');
  protected readonly current = computed(() => this.tabs().some(tab => tab.value === this.selected()) ? this.selected() : this.tabs()[0]?.value);
  protected choose(value: string): void {
    if (value === this.current()) return;
    if (this.value() === undefined) this.selected.set(value);
    this.changed.emit(value);
  }
  protected leave(event: FocusEvent): void {
    if (!this.list()?.nativeElement.contains(event.relatedTarget as Node | null)) this.focused.set(null);
  }
  protected keyDown(event: KeyboardEvent, index: number): void {
    const tabs = this.tabs();
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    this.focused.set(tabs[next].value);
    this.list()?.nativeElement.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
    if (this.activation() === 'automatic') this.choose(tabs[next].value);
  }
}
