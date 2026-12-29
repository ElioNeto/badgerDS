import './table.css';

export interface TableColumn { key: string; label: string; sortable?: boolean }
export interface TableRow { id: string; cells: Readonly<Record<string, string | number | null>> }
export interface TableSort { key: string; direction: 'ascending' | 'descending' }
export interface TableProps {
  caption: string;
  columns: readonly TableColumn[];
  rows: readonly TableRow[];
  sort?: TableSort;
  onSortChange?: (sort: TableSort) => void;
}

/** Rows are rendered in caller-provided order; sort changes are requests for the owner to apply. */
export function Table({ caption, columns, rows, sort, onSortChange }: Readonly<TableProps>) {
  function requestSort(key: string) {
    const direction = sort?.key === key && sort.direction === 'ascending' ? 'descending' : 'ascending';
    onSortChange?.({ key, direction });
  }
  return <div className="bds-table-scroll bds-focus" role="region" aria-label={caption} tabIndex={0}>
    <table className="bds-table"><caption>{caption}</caption><thead><tr>
      {columns.map(column => <th key={column.key} scope="col" aria-sort={sort?.key === column.key ? sort.direction : undefined}>
        {column.sortable ? <span className="bds-focus-room"><button type="button" className="bds-table__sort bds-focus" onClick={() => requestSort(column.key)}>{column.label}{sort?.key === column.key && <span className="bds-table__indicator" aria-hidden="true">{sort.direction === 'ascending' ? '↑' : '↓'}</span>}</button></span> : column.label}
      </th>)}
    </tr></thead><tbody>
      {rows.map(row => <tr key={row.id}>{columns.map(column => <td key={column.key}>{row.cells[column.key] ?? ''}</td>)}</tr>)}
    </tbody></table>
  </div>;
}
