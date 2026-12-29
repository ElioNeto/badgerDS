import type { Meta, StoryObj } from '@storybook/react-vite';
import { Component, signal } from '@angular/core';
import { BdsLiveTerminal } from '@teamcode/badgerds-angular';
import { LiveTerminal, type LiveTerminalState } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

export default { title: 'Composites/Live terminal' } satisfies Meta;
const sample = ['Starting task', 'Task ready'];
const label = 'Task output';
const notices = {
  loading: 'Connecting to terminal…', empty: 'Waiting for output.',
  error: 'Could not read terminal output.', limit: 'Showing partial terminal output.',
};
const nextEntry = (count: number) => `Output line ${count + 1}`;
// The consumer keeps three records and supplies the number discarded before the window.
const initial = { entries: sample, offset: 0 };
function append(current: typeof initial) {
  const entries = [...current.entries, nextEntry(current.offset + current.entries.length)];
  const discarded = Math.max(0, entries.length - 3);
  return { entries: entries.slice(discarded), offset: current.offset + discarded };
}
const layout = { display: 'grid', gap: 'var(--space-4)' };

class AngularStream {
  readonly label = label;
  readonly notices = notices;
  readonly window = signal(initial);
  append() { this.window.update(append); }
}
Component({ selector: 'bds-story-live-terminal', imports: [BdsLiveTerminal], template: `
  <bds-live-terminal [label]="label" [notices]="notices" [lines]="window().entries" [offset]="window().offset" />
  <button type="button" (click)="append()">Append line</button>
` })(AngularStream);

function ReactStream() {
  const [window, setWindow] = useState(initial);
  return <><LiveTerminal label={label} notices={notices} lines={window.entries} offset={window.offset} />
    <button type="button" onClick={() => setWindow(append)}>Append line</button>
  </>;
}

export const Streaming: StoryObj = { render: () => <div style={layout}>
  <section><h3>React</h3><ReactStream /></section>
  <section><h3>Angular</h3><AngularComponent component={AngularStream} inputs={{}} /></section>
</div> };

function stateStory(state: LiveTerminalState): StoryObj {
  const inputs = { label, notices, state, lines: state === 'limit' ? sample : [] };
  return { render: () => <div style={layout}>
    <section><h3>React</h3><LiveTerminal {...inputs} /></section>
    <section><h3>Angular</h3><AngularComponent component={BdsLiveTerminal} inputs={inputs} /></section>
  </div> };
}
export const Loading = stateStory('loading');
export const Empty = stateStory('empty');
export const ErrorState = stateStory('error');
export const Limit = stateStory('limit');
