import type { Meta, StoryObj } from '@storybook/react-vite';
import { Component, signal } from '@angular/core';
import { BdsTranscript } from '@teamcode/badgerds-angular';
import { Transcript, type TranscriptState } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';
import { createLogWindowFixture } from './log-window-fixture';

export default { title: 'Composites/Transcript' } satisfies Meta;
const sample = [{ author: 'Operator', text: 'Check the build.' }, { author: 'Agent', text: 'The build is ready.' }];
const label = 'Build conversation';
const notices = {
  loading: 'Loading transcript…', empty: 'No messages yet.',
  error: 'Could not load the transcript.', limit: 'Showing a partial transcript.',
};
const { initial, append } = createLogWindowFixture(sample, count => ({ author: 'Agent', text: `Update ${count + 1}` }));
const layout = { display: 'grid', gap: 'var(--space-4)' };

class AngularStream {
  readonly label = label;
  readonly notices = notices;
  readonly window = signal(initial);
  append() { this.window.update(append); }
}
Component({ selector: 'bds-story-transcript', imports: [BdsTranscript], template: `
  <bds-transcript [label]="label" [notices]="notices" [messages]="window().entries" [offset]="window().offset" />
  <button type="button" (click)="append()">Append message</button>
` })(AngularStream);

function ReactStream() {
  const [window, setWindow] = useState(initial);
  return <><Transcript label={label} notices={notices} messages={window.entries} offset={window.offset} />
    <button type="button" onClick={() => setWindow(append)}>Append message</button>
  </>;
}

export const Streaming: StoryObj = { render: () => <div style={layout}>
  <section><h3>React</h3><ReactStream /></section>
  <section><h3>Angular</h3><AngularComponent component={AngularStream} inputs={{}} /></section>
</div> };

function stateStory(state: TranscriptState): StoryObj {
  const inputs = { label, notices, state, messages: state === 'limit' ? sample : [] };
  return { render: () => <div style={layout}>
    <section><h3>React</h3><Transcript {...inputs} /></section>
    <section><h3>Angular</h3><AngularComponent component={BdsTranscript} inputs={inputs} /></section>
  </div> };
}
export const Loading = stateStory('loading');
export const Empty = stateStory('empty');
export const ErrorState = stateStory('error');
export const Limit = stateStory('limit');
