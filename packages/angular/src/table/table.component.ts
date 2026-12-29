import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewEncapsulation, afterNextRender, inject, input, output, viewChild } from '@angular/core';

export interface TableColumn { key: string; label: string; sortable?: boolean }
export interface TableRow { id: string; cells: Readonly<Record<string, string | number | null>> }
export interface TableSort { key: string; direction: 'ascending' | 'descending' }

@Component({
  selector: 'bds-table', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' }, styleUrl: './table.css',
  template: `<section #scroll class="bds-table-scroll bds-focus" [attr.aria-label]="caption()">
    <table class="bds-table"><caption>{{ caption() }}</caption><thead><tr>
      @for (column of columns(); track column.key) {
        <th scope="col" [attr.aria-sort]="sort()?.key === column.key ? sort()?.direction : null">
          @if (column.sortable) {
            <span class="bds-focus-room"><button type="button" class="bds-table__sort bds-focus" (click)="requestSort(column.key)">{{ column.label }}@if (sort()?.key === column.key) { <span class="bds-table__indicator" aria-hidden="true">{{ sort()?.direction === 'ascending' ? '↑' : '↓' }}</span> }</button></span>
          } @else { {{ column.label }} }
        </th>
      }
    </tr></thead><tbody>
      @for (row of rows(); track row.id) { <tr>@for (column of columns(); track column.key) { <td>{{ row.cells[column.key] ?? '' }}</td> }</tr> }
    </tbody></table>
  </section>`,
})
export class BdsTable {
  readonly caption = input.required<string>();
  readonly columns = input.required<readonly TableColumn[]>();
  readonly rows = input.required<readonly TableRow[]>();
  readonly sort = input<TableSort>();
  readonly sortChange = output<TableSort>();
  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');
  private readonly destroy = inject(DestroyRef);
  constructor() {
    afterNextRender(() => {
      const region = this.scroll().nativeElement;
      const update = () => {
        if (region.scrollWidth > region.clientWidth) region.tabIndex = 0;
        else region.removeAttribute('tabindex');
      };
      const observer = new ResizeObserver(update);
      observer.observe(region);
      const table = region.querySelector('table');
      if (table) observer.observe(table);
      update();
      this.destroy.onDestroy(() => observer.disconnect());
    });
  }
  protected requestSort(key: string): void {
    const current = this.sort();
    const direction = current?.key === key && current.direction === 'ascending' ? 'descending' : 'ascending';
    this.sortChange.emit({ key, direction });
  }
}
