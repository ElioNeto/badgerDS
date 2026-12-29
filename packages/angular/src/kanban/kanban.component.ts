import {
  APP_ID, inject, ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, afterRenderEffect,
  input, output, viewChild,
} from '@angular/core';

export type KanbanState = 'ready' | 'loading' | 'empty' | 'error' | 'limit';
export interface KanbanCard { id: string; title: string }
export interface KanbanColumn { id: string; title: string; cards: readonly KanbanCard[] }
export interface KanbanMove { cardId: string; fromColumnId: string; toColumnId: string }

export interface KanbanLabels {
  loading: string;
  empty: string;
  emptyColumn: string;
  error: string;
  limit: string;
  /** Use {column} where the destination column title should appear. */
  moveTo: string;
}

let nextBoard = 0;

@Component({
  selector: 'bds-kanban', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './kanban.css',
  template: `<section #board class="bds-kanban bds-focus" tabindex="-1" [attr.aria-label]="label()"
    (focusout)="onFocusOut($event)">
    <h2>{{ label() }}</h2>
    @if (state() === 'loading') { <p>{{ labels().loading }}</p> }
    @if (state() === 'error') { <p>{{ labels().error }}</p> }
    @if (state() === 'empty' || (state() === 'ready' && !columns().length)) { <p>{{ labels().empty }}</p> }
    @if (state() === 'limit') { <p>{{ labels().limit }}</p> }
    @if (state() === 'ready' || state() === 'limit') {
      <div class="bds-kanban__columns">
        @for (column of columns(); track column.id; let columnIndex = $index) {
          <section class="bds-kanban__column" [attr.aria-label]="column.title">
            <h3>{{ column.title }}</h3>
            @if (!column.cards.length) { <p>{{ labels().emptyColumn }}</p> }
            @else {
              <ul class="bds-kanban__cards">
                @for (card of column.cards; track card.id) {
                  @let titleId = titlePrefix + columnIndex + '-' + $index;
                  <li class="bds-kanban__card">
                    <span [id]="titleId" tabindex="-1" class="bds-kanban__title bds-focus" [attr.data-card-id]="card.id">{{ card.title }}</span>
                    @if (state() === 'ready') {
                      @for (dest of columns(); track dest.id) {
                        @if (dest.id !== column.id) {
                          <span class="bds-focus-room"><button #button type="button" class="bds-kanban__move bds-focus"
                            [attr.aria-describedby]="titleId"
                            (click)="request(button, card.id, column.id, dest.id)">{{ moveLabel(dest.title) }}</button></span>
                        }
                      }
                    }
                  </li>
                }
              </ul>
            }
          </section>
        }
      </div>
    }
  </section>`,
})
export class BdsKanban {
  protected readonly titlePrefix = `${inject(APP_ID)}-kanban-${++nextBoard}-`;
  readonly labels = input.required<KanbanLabels>();
  readonly label = input.required<string>();
  readonly columns = input.required<readonly KanbanColumn[]>();
  readonly state = input<KanbanState>('ready');
  readonly moveRequested = output<KanbanMove>();
  private readonly board = viewChild.required<ElementRef<HTMLElement>>('board');
  private initiated: { button: HTMLButtonElement; move: KanbanMove; parked: boolean } | null = null;

  constructor() {
    afterRenderEffect(onCleanup => {
      const node = this.board().nativeElement;
      // A pointer press on non-focusable text leaves focus on body, just like a card being removed.
      const onPointerDown = (event: PointerEvent) => {
        if (this.initiated && !event.composedPath().includes(node)) this.initiated = null;
      };
      node.ownerDocument.addEventListener('pointerdown', onPointerDown, true);
      onCleanup(() => node.ownerDocument.removeEventListener('pointerdown', onPointerDown, true));
    });

    afterRenderEffect(() => {
      const columns = this.columns();
      const state = this.state();
      const interaction = this.initiated;
      if (!interaction || interaction.button.isConnected) return;
      const node = this.board().nativeElement;
      const expectedFocus = interaction.parked ? node : node.ownerDocument.body;
      if (node.ownerDocument.activeElement !== expectedFocus) {
        this.initiated = null;
        return;
      }
      if (state === 'loading') {
        // Keep a stable focus target while the owner reloads the cards. The user may tab away.
        interaction.parked = true;
        node.focus();
        return;
      }
      this.initiated = null;
      const { cardId, toColumnId } = interaction.move;
      if (!columns.find(column => column.id === toColumnId)?.cards.some(card => card.id === cardId)) return;
      const titles = node.querySelectorAll<HTMLElement>('[data-card-id]');
      Array.from(titles).find(title => title.dataset['cardId'] === cardId)?.focus();
    });
  }

  protected moveLabel(column: string): string {
    return this.labels().moveTo.replaceAll('{column}', () => column);
  }

  protected onFocusOut(event: FocusEvent): void {
    // A transfer to a different control relinquishes focus. DOM removal has no related target.
    if (event.relatedTarget) this.initiated = null;
  }

  protected request(button: HTMLButtonElement, cardId: string, fromColumnId: string, toColumnId: string): void {
    const move = { cardId, fromColumnId, toColumnId };
    this.initiated = button.ownerDocument.activeElement === button ? { button, move, parked: false } : null;
    this.moveRequested.emit(move);
  }
}
