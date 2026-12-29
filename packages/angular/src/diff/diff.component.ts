import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input } from '@angular/core';
import type { DiffLabels, DiffView } from './types';

@Component({
  selector: 'bds-diff', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  styleUrl: './diff.css', host: { style: 'display: contents' },
  template: `<figure class="bds-diff">
    <figcaption>{{ label() }}</figcaption>
    @let model = view();
    @if (model.state === 'ready') {
      @for (run of runs(); track run.key) {
        <div class="bds-diff__block" [attr.data-change]="run.kind">
          <span>{{ labels()[run.kind] }}</span><pre class="bds-diff__text"><code>{{ run.value }}</code></pre>
        </div>
      } @empty { <p><output>{{ labels().empty }}</output></p> }
    } @else { <p><output>{{ model.message }}</output></p> }
  </figure>`,
})
export class BdsDiff {
  readonly label = input.required<string>();
  readonly labels = input.required<DiffLabels>();
  readonly view = input.required<DiffView>();
  protected readonly runs = computed(() => {
    const view = this.view();
    if (view.state !== 'ready') return [];
    const usedIds = new Set<string>();
    const occurrences = new Map<string, number>();
    return view.changes.map(change => {
      let kind: 'added' | 'removed' | 'unchanged' = 'unchanged';
      if (change.added) kind = 'added';
      else if (change.removed) kind = 'removed';
      if (change.id !== undefined && !usedIds.has(change.id)) {
        usedIds.add(change.id);
        return { key: 'id:' + change.id, kind, value: change.value };
      }
      const signature = kind + ':' + change.value;
      const ordinal = occurrences.get(signature) ?? 0;
      occurrences.set(signature, ordinal + 1);
      return { key: ordinal + ':' + signature, kind, value: change.value };
    });
  });
}
