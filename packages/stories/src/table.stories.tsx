import type { Meta, StoryObj } from '@storybook/react-vite';
import { Component, computed, signal } from '@angular/core';
import { BdsTable } from '@teamcode/badgerds-angular';
import { Table, type TableColumn, type TableRow, type TableSort } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Components/Table' };
export default meta;
const columns: TableColumn[] = [
  { key: 'name', label: 'Name', sortable: true }, { key: 'role', label: 'Role', sortable: true },
  { key: 'team', label: 'Team' }, { key: 'location', label: 'Location' },
];
const rows: TableRow[] = [
  { id: '1', cells: { name: 'Mira', role: 'Designer', team: 'Product', location: 'Remote' } },
  { id: '2', cells: { name: 'Alex', role: 'Engineer', team: 'Platform', location: 'Remote' } },
  { id: '3', cells: { name: 'Sam', role: 'Researcher', team: 'Product', location: 'Office' } },
];
function ordered(sort: TableSort | undefined) {
  if (!sort) return rows;
  return [...rows].sort((a, b) => {
    const left = String(a.cells[sort.key] ?? '');
    const right = String(b.cells[sort.key] ?? '');
    return left.localeCompare(right) * (sort.direction === 'ascending' ? 1 : -1);
  });
}
class AngularTableExample {
  readonly columns = columns;
  readonly sort = signal<TableSort | undefined>(undefined);
  readonly rows = computed(() => ordered(this.sort()));
}
Component({ selector: 'bds-story-table', imports: [BdsTable], template: `
  <bds-table caption="Team members" [columns]="columns" [rows]="rows()" [sort]="sort()" (sortChange)="sort.set($event)" />
` })(AngularTableExample);
function ReactTableExample() {
  const [sort, setSort] = useState<TableSort>();
  return <Table caption="Team members" columns={columns} rows={ordered(sort)} sort={sort} onSortChange={setSort} />;
}
export const Sortable: StoryObj = { render: () => <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
  <section style={{ width: '20rem', maxWidth: '100%' }}><h3>React</h3><ReactTableExample /></section>
  <section style={{ width: '20rem', maxWidth: '100%' }}><h3>Angular</h3><AngularComponent component={AngularTableExample} inputs={{}} /></section>
</div> };
