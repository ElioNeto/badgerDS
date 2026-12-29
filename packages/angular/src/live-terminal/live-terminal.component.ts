import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input } from '@angular/core';
import { logLabels } from '../transcript/display-text';
import { type LiveTerminalNotices, terminalWindow, type LiveTerminalState } from './terminal-data';

@Component({
  selector: 'bds-live-terminal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' },
  styleUrl: './live-terminal.css',
  template: `<div class="bds-live-terminal" [attr.data-state]="view().state">
    @if (view().state === 'error') { <p role="alert">{{ copy().notice }}</p> }
    @else { <output>{{ copy().notice }}</output> }
    <div role="log" [attr.aria-label]="copy().label" aria-relevant="additions text" [attr.aria-busy]="view().state === 'loading'">
      @for (entry of view().entries; track entry.index) { <pre>{{ entry.value }}</pre> }
    </div>
  </div>`,
})
export class BdsLiveTerminal {
  readonly label = input.required<string>();
  readonly notices = input.required<LiveTerminalNotices>();
  readonly lines = input<readonly string[]>([]);
  /** Number of earlier entries discarded by the producer. */
  readonly offset = input(0);
  readonly state = input<LiveTerminalState>('ready');
  protected readonly view = computed(() => terminalWindow(this.lines(), this.state(), this.offset()));
  protected readonly copy = computed(() => logLabels(this.label(), this.notices(), this.view().state));
}
