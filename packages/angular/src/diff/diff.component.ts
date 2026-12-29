import { ChangeDetectionStrategy, Component, ViewEncapsulation, input } from '@angular/core';
import type { DiffLabels, DiffView } from './types';

@Component({
  selector: 'bds-diff', changeDetection: ChangeDetectionStrategy.OnPush, encapsulation: ViewEncapsulation.None,
  styleUrl: './diff.css', host: { style: 'display: contents' },
  template: `<figure class="bds-diff">
    <figcaption>{{ label() }}</figcaption>
    @let model = view();
    @if (model.state === 'ready') {
      @for (change of model.changes; track $index) {
        @let kind = change.added ? 'added' : change.removed ? 'removed' : 'unchanged';
        <div class="bds-diff__block" [attr.data-change]="kind">
          <span>{{ labels()[kind] }}</span><pre class="bds-diff__text"><code>{{ change.value }}</code></pre>
        </div>
      } @empty { <p role="status">{{ labels().empty }}</p> }
    } @else { <p role="status">{{ model.message }}</p> }
  </figure>`,
})
export class BdsDiff {
  readonly label = input.required<string>();
  readonly labels = input.required<DiffLabels>();
  readonly view = input.required<DiffView>();
}
