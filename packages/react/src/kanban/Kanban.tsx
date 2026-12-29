import { useId, useLayoutEffect, useRef } from 'react';
import './kanban.css';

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

export interface KanbanProps {
  labels: KanbanLabels;
  label: string;
  columns: readonly KanbanColumn[];
  state?: KanbanState;
  onMoveRequested?: (move: KanbanMove) => void;
}

export function Kanban({ label, labels, columns, state = 'ready', onMoveRequested }: Readonly<KanbanProps>) {
  const titlePrefix = useId();
  const board = useRef<HTMLElement>(null);
  const initiated = useRef<{ button: HTMLButtonElement; move: KanbanMove; parked: boolean } | null>(null);
  useLayoutEffect(() => {
    const node = board.current!;
    // A pointer press on non-focusable text leaves focus on body, just like a card being removed.
    const onPointerDown = (event: PointerEvent) => {
      if (initiated.current && !event.composedPath().includes(node)) initiated.current = null;
    };
    node.ownerDocument.addEventListener('pointerdown', onPointerDown, true);
    return () => node.ownerDocument.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  useLayoutEffect(() => {
    const interaction = initiated.current;
    if (!interaction || interaction.button.isConnected) return;
    const node = board.current!;
    const expectedFocus = interaction.parked ? node : node.ownerDocument.body;
    if (node.ownerDocument.activeElement !== expectedFocus) {
      initiated.current = null;
      return;
    }
    if (state === 'loading') {
      // Keep a stable focus target while the owner reloads the cards. The user may tab away.
      interaction.parked = true;
      node.focus();
      return;
    }
    initiated.current = null;
    const { cardId, toColumnId } = interaction.move;
    if (!columns.find(column => column.id === toColumnId)?.cards.some(card => card.id === cardId)) return;
    const titles = node.querySelectorAll<HTMLElement>('[data-card-id]');
    Array.from(titles).find(title => title.dataset.cardId === cardId)?.focus();
  }, [columns, state]);

  const empty = state === 'empty' || (state === 'ready' && !columns.length);
  return <section ref={board} className="bds-kanban bds-focus" tabIndex={-1} aria-label={label}
    onBlur={event => {
      // Explicit focus transfer cancels restoration even if the next control later loses focus.
      // Removing a focused card during rendering has no related target.
      if (event.relatedTarget) initiated.current = null;
    }}>
    <h2>{label}</h2>
    {state === 'loading' && <p>{labels.loading}</p>}
    {state === 'error' && <p>{labels.error}</p>}
    {empty && <p>{labels.empty}</p>}
    {state === 'limit' && <p>{labels.limit}</p>}
    {(state === 'ready' || state === 'limit') && <div className="bds-kanban__columns">
      {columns.map((column, columnIndex) => <section key={column.id} className="bds-kanban__column" aria-label={column.title}>
        <h3>{column.title}</h3>
        {column.cards.length === 0 ? <p>{labels.emptyColumn}</p> : <ul className="bds-kanban__cards">
          {column.cards.map((card, cardIndex) => <li className="bds-kanban__card" key={card.id}>
            <span id={`${titlePrefix}-${columnIndex}-${cardIndex}`} tabIndex={-1} className="bds-kanban__title bds-focus" data-card-id={card.id}>{card.title}</span>
            {state === 'ready' && columns.filter(dest => dest.id !== column.id).map(dest =>
              <span key={dest.id} className="bds-focus-room">
                <button type="button" className="bds-kanban__move bds-focus"
                  aria-describedby={`${titlePrefix}-${columnIndex}-${cardIndex}`} onClick={event => {
                    const move = { cardId: card.id, fromColumnId: column.id, toColumnId: dest.id };
                    const button = event.currentTarget;
                    initiated.current = button.ownerDocument.activeElement === button ? { button, move, parked: false } : null;
                    onMoveRequested?.(move);
                  }}>{labels.moveTo.replaceAll('{column}', () => dest.title)}</button>
              </span>)}
          </li>)}
        </ul>}
      </section>)}
    </div>}
  </section>;
}
