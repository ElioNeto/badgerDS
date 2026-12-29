import type { ComponentContract } from '../types';
import { keyBinding } from '../scenarios/descriptors';

const columns = [{ key: 'name', label: 'Name', sortable: true }, { key: 'role', label: 'Role', sortable: true }];
const rows = [{ id: 'one', cells: { name: 'Ada', role: 'Engineer' } }, { id: 'two', cells: { name: 'Lin', role: 'Designer' } }];
export const contract: ComponentContract = {
  name: 'table', parts: ['root', 'name-header', 'name-sort', 'role-header', 'role-sort'],
  props: [
    { name: 'caption', type: 'string', required: true, description: 'Visible caption and accessible name of the scroll region.' },
    { name: 'columns', type: 'TableColumn[]', required: true, description: 'Columns in display order.' },
    { name: 'rows', type: 'TableRow[]', required: true, description: 'Rows in caller-provided order.' },
    { name: 'sort', type: 'TableSort', required: false, description: 'The sort applied by the caller.' },
  ],
  events: [{ name: 'sortChange', payload: 'TableSort', description: 'A requested sort; the caller applies it to the rows.' }],
  states: [
    { name: 'unsorted', description: 'No column has an active sort.' },
    { name: 'ascending', description: 'One column is sorted ascending.' },
    { name: 'descending', description: 'One column is sorted descending.' },
  ],
  keyboard: [keyBinding('Enter', 'name-sort', 'Request a sort on the focused column.', 'Native table with button in sortable header')],
  scenarios: [
    { name: 'no sort has no aria-sort', states: ['unsorted'], props: { caption: 'People', columns, rows }, steps: [],
      expect: { aria: { 'name-header': { 'aria-sort': null }, 'role-header': { 'aria-sort': null } }, events: [] } },
    { name: 'ascending column is announced', states: ['ascending'], props: { caption: 'People', columns, rows, sort: { key: 'name', direction: 'ascending' } }, steps: [],
      expect: { aria: { 'name-header': { 'aria-sort': 'ascending' }, 'role-header': { 'aria-sort': null } }, events: [] } },
    { name: 'descending column is announced', states: ['descending'], props: { caption: 'People', columns, rows, sort: { key: 'name', direction: 'descending' } }, steps: [],
      expect: { aria: { 'name-header': { 'aria-sort': 'descending' }, 'role-header': { 'aria-sort': null } }, events: [] } },
    { name: 'keyboard requests descending', states: ['ascending'], props: { caption: 'People', columns, rows, sort: { key: 'name', direction: 'ascending' } },
      steps: [{ kind: 'press', target: 'name-sort', key: 'Enter' }], expect: { events: [{ name: 'sortChange', detail: { key: 'name', direction: 'descending' } }] } },
  ],
};
