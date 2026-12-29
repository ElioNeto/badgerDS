import { Component, Input, signal } from '@angular/core';
import type { StoryObj } from '@storybook/react-vite';
import { BdsKanban } from '@teamcode/badgerds-angular';
import { Kanban, type KanbanColumn, type KanbanMove, type KanbanState } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

export default { title: 'Composites/Kanban' };
const labels = {
  loading: 'Loading board…', empty: 'No cards on this board.', emptyColumn: 'No cards.',
  error: 'Unable to load board.', limit: 'Board limit reached. Moves are unavailable.', moveTo: 'Move to {column}',
};
const initial: readonly KanbanColumn[] = [
  { id: 'planned', title: 'Planned', cards: [{ id: 'copy', title: 'Review copy' }, { id: 'icons', title: 'Update icons' }] },
  { id: 'active', title: 'In progress', cards: [{ id: 'layout', title: 'Test layout' }] },
  { id: 'done', title: 'Done', cards: [] },
];

function applyMove(columns: readonly KanbanColumn[], { cardId, fromColumnId, toColumnId }: KanbanMove) {
  const card = columns.find(column => column.id === fromColumnId)?.cards.find(item => item.id === cardId);
  if (!card || fromColumnId === toColumnId || !columns.some(column => column.id === toColumnId)) return columns;
  return columns.map(column => {
    if (column.id === fromColumnId) return { ...column, cards: column.cards.filter(item => item.id !== cardId) };
    if (column.id === toColumnId) return { ...column, cards: [...column.cards, card] };
    return column;
  });
}

class AngularBoardExample {
  readonly labels = labels;
  readonly columns = signal(initial);
  state: KanbanState = 'ready';
  move(request: KanbanMove) { this.columns.update(columns => applyMove(columns, request)); }
}
Input()(AngularBoardExample.prototype, 'state');
Component({ selector: 'bds-story-kanban', imports: [BdsKanban], template: `
  <bds-kanban [labels]="labels" label="Design tasks" [columns]="columns()" [state]="state" (moveRequested)="move($event)" />
` })(AngularBoardExample);

function Board({ state = 'ready' }: Readonly<{ state?: KanbanState }>) {
  const [columns, setColumns] = useState(initial);
  return <>
    <h3>React</h3>
    <Kanban labels={labels} label="Design tasks" columns={columns} state={state}
      onMoveRequested={move => setColumns(current => applyMove(current, move))} />
    <h3>Angular</h3>
    <AngularComponent component={AngularBoardExample} inputs={{ state }} />
  </>;
}
export const Ready: StoryObj = { render: () => <Board /> };
export const Loading: StoryObj = { render: () => <Board state="loading" /> };
export const Empty: StoryObj = { render: () => <Board state="empty" /> };
export const error: StoryObj = { render: () => <Board state="error" /> };
export const Limit: StoryObj = { render: () => <Board state="limit" /> };
