import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsCombobox } from '@teamcode/badgerds-angular';
import { Combobox, type ComboboxProps, type SelectOption } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Components/Combobox' };
export default meta;

const options: SelectOption[] = [
  { value: 'amber', label: 'Amber' },
  { value: 'blue', label: 'Blue', disabled: true },
  { value: 'green', label: 'Green' },
];

function Pair({ value, ...props }: Readonly<ComboboxProps>) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
      <section><h3>React</h3><Combobox {...props} defaultValue={value} /></section>
      <section><h3>Angular</h3><AngularComponent component={BdsCombobox} inputs={value === undefined ? props : { ...props, value }} /></section>
    </div>
  );
}

const base = { label: 'Colour', options, placeholder: 'Choose a colour', noResultsText: 'No colours match.' };
const story = (props: ComboboxProps): StoryObj => ({ render: () => <Pair {...props} /> });
export const Empty = story(base);
export const Selected = story({ ...base, value: 'green' });
export const Required = story({ ...base, required: true });
export const Disabled = story({ ...base, value: 'amber', disabled: true });
