import { APP_ID, ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, inject, input, output, signal, viewChild } from '@angular/core';

export interface MenuItem { value: string; label: string; disabled?: boolean }
let nextId = 0;

@Component({
  selector: 'bds-menu', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './menu.css',
  template: `<div #root class="bds-menu" (focusout)="leave($event)">
    <span class="bds-focus-room"><button #trigger type="button" class="bds-menu__trigger bds-focus"
      aria-haspopup="menu" [attr.aria-expanded]="open()" [attr.aria-controls]="open() ? id : null"
      (click)="open() ? close(false) : show(0)" (keydown)="triggerKey($event)">{{ label() }}</button></span>
    @if (open()) {
      <div [id]="id" role="menu" tabindex="-1" [attr.aria-label]="label()" class="bds-menu__items" (keydown)="keyDown($event)">
        @for (item of items(); track item.value; let index = $index) {
          <button type="button" role="menuitem" class="bds-menu__item bds-focus" [attr.tabindex]="index === active() ? 0 : -1"
            [attr.aria-disabled]="item.disabled ? 'true' : null" (focus)="active.set(index)" (click)="choose(item)">{{ item.label }}</button>
        }
      </div>
    }
  </div>`,
})
export class BdsMenu {
  readonly label = input.required<string>();
  readonly items = input.required<readonly MenuItem[]>();
  readonly selected = output<string>();
  protected readonly id = `${inject(APP_ID)}-menu-${nextId++}`;
  protected readonly open = signal(false);
  protected readonly active = signal(0);
  private readonly root = viewChild<ElementRef<HTMLDivElement>>('root');
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private search = { text: '', time: 0 };
  private focus(index: number): void {
    this.active.set(index);
    requestAnimationFrame(() => this.root()?.nativeElement.querySelectorAll<HTMLButtonElement>('[role=menuitem]')[index]?.focus());
  }
  protected show(index: number): void { this.open.set(true); this.focus(index); }
  protected close(restore: boolean): void { this.open.set(false); if (restore) this.trigger()?.nativeElement.focus(); }
  protected choose(item: MenuItem): void { if (!item.disabled) { this.selected.emit(item.value); this.close(true); } }
  protected leave(event: FocusEvent): void { if (!this.root()?.nativeElement.contains(event.relatedTarget as Node | null)) this.close(false); }
  protected triggerKey(event: KeyboardEvent): void {
    if (this.items().length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault(); this.show(event.key === 'ArrowDown' ? 0 : this.items().length - 1);
    }
  }
  protected keyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') { event.preventDefault(); this.close(true); return; }
    if (event.key === 'Tab') { this.close(false); return; }
    const items = this.items();
    if (!items.length) return;
    let index: number;
    switch (event.key) {
      case 'ArrowDown': index = (this.active() + 1) % items.length; break;
      case 'ArrowUp': index = (this.active() + items.length - 1) % items.length; break;
      case 'Home': index = 0; break;
      case 'End': index = items.length - 1; break;
      default: {
        if (event.key.length !== 1 || event.ctrlKey || event.altKey || event.metaKey) return;
        const now = Date.now();
        const char = event.key.toLocaleLowerCase();
        const previous = now - this.search.time < 500 ? this.search.text : '';
        const query = previous === char ? char : previous + char;
        this.search = { text: query, time: now };
        index = items.findIndex((_, offset) => items[(this.active() + 1 + offset) % items.length].label.toLocaleLowerCase().startsWith(query));
        if (index < 0) return;
        index = (this.active() + 1 + index) % items.length;
      }
    }
    event.preventDefault(); this.focus(index);
  }
}
