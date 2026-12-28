import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsSelect } from '@teamcode/badgerds-angular';
import { Select, type SelectOption, type SelectProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Components/Select' };
export default meta;

const options: SelectOption[] = [
  { value: 'amber', label: 'Amber' },
  { value: 'blue', label: 'Blue', disabled: true },
  { value: 'green', label: 'Green' },
];

function Pair({ value, ...props }: Readonly<SelectProps>) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
      <section><h3>React</h3><Select {...props} defaultValue={value} /></section>
      <section><h3>Angular</h3><AngularComponent component={BdsSelect} inputs={value === undefined ? props : { ...props, value }} /></section>
    </div>
  );
}

const story = (props: SelectProps): StoryObj => ({ render: () => <Pair {...props} /> });
export const Empty = story({ label: 'Colour', options, placeholder: 'Choose a colour' });
export const Selected = story({ label: 'Colour', options, value: 'green' });
export const Required = story({ label: 'Colour', options, placeholder: 'Choose a colour', required: true });
export const Disabled = story({ label: 'Colour', options, value: 'amber', disabled: true });
