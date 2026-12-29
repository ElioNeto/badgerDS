import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input } from '@angular/core';
import { logLabels } from './display-text';
import { type TranscriptNotices, transcriptWindow, type TranscriptState, type TranscriptMessage } from './transcript-data';

@Component({
  selector: 'bds-transcript',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' },
  styleUrl: './transcript.css',
  template: `<div class="bds-transcript" [attr.data-state]="view().state">
    <p>@if (view().state === 'error') { <span role="alert">{{ copy().notice }}</span> }
      @else { <output>{{ copy().notice }}</output> }</p>
    <div [style.margin-block-start]="copy().notice ? null : '0'" role="log" [attr.aria-label]="copy().label" aria-relevant="additions text" [attr.aria-busy]="view().state === 'loading'">
      <ol>@for (entry of view().entries; track entry.index) {
        <li><strong>{{ entry.value.author }}</strong><p>{{ entry.value.text }}</p></li>
      }</ol>
    </div>
  </div>`,
})
export class BdsTranscript {
  readonly label = input.required<string>();
  readonly notices = input.required<TranscriptNotices>();
  readonly messages = input<readonly TranscriptMessage[]>([]);
  /** Number of earlier entries discarded by the producer. */
  readonly offset = input(0);
  readonly state = input<TranscriptState>('ready');
  protected readonly view = computed(() => transcriptWindow(this.messages(), this.state(), this.offset()));
  protected readonly copy = computed(() => logLabels(this.label(), this.notices(), this.view().state));
}
