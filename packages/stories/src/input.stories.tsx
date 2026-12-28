import { Component } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsInput } from '@teamcode/badgerds-angular';
import { Input, type InputProps } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Components/Input' };
export default meta;

function Pair({ value, ...props }: Readonly<InputProps>) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
      <section><h3>React</h3><Input {...props} defaultValue={value} /></section>
      <section><h3>Angular</h3><AngularComponent component={BdsInput} inputs={value === undefined ? props : { ...props, value }} /></section>
    </div>
  );
}

const story = (props: InputProps): StoryObj => ({ render: () => <Pair {...props} /> });
export const Empty = story({ label: 'Title' });
export const Filled = story({ label: 'Title', value: 'Draft' });
export const Email = story({ label: 'Email', type: 'email' });
export const Required = story({ label: 'Title', required: true });
export const Disabled = story({ label: 'Title', value: 'Draft', disabled: true });
export const ReadOnly = story({ label: 'Title', value: 'Draft', readOnly: true });

function ErrorExample() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
      <section><h3>React</h3><Input label="Title" invalid describedBy="react-input-error" /><p id="react-input-error">Enter a title.</p></section>
      <section><h3>Angular</h3><AngularComponent component={BdsInput} inputs={{ label: 'Title', invalid: true, describedBy: 'angular-input-error' }} /><p id="angular-input-error">Enter a title.</p></section>
    </div>
  );
}
export const Invalid: StoryObj = { render: () => <ErrorExample /> };

class AngularCount {
  count = 0;
  announced = 0;
  announce(event: FocusEvent): void {
    if (event.target instanceof HTMLInputElement) this.announced = event.target.value.length;
  }
}
Component({
  selector: 'bds-story-input-count',
  imports: [BdsInput],
  template: `<div (focusout)="announce($event)"><bds-input label="Title" describedBy="angular-input-count" (changed)="count = $event.length" /><p id="angular-input-count">{{ count }} characters</p><p aria-live="polite">Last announced: {{ announced }} characters</p></div>`,
})(AngularCount);

function CountExample() {
  const [count, setCount] = useState(0);
  const [announced, setAnnounced] = useState(0);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
      <section><h3>React</h3><Input label="Title" describedBy="react-input-count" onChanged={(value) => setCount(value.length)} onBlur={(event) => setAnnounced(event.currentTarget.value.length)} /><p id="react-input-count">{count} characters</p><p aria-live="polite">Last announced: {announced} characters</p></section>
      <section><h3>Angular</h3><AngularComponent component={AngularCount} inputs={{}} /></section>
    </div>
  );
}
export const CharacterCount: StoryObj = { render: () => <CountExample /> };
