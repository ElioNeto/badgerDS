import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsCheckbox } from '@teamcode/badgerds-angular';
import { Checkbox, type CheckboxProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';
import { RequiredFieldExample } from './required-field';

// Checkbox: one story per visual state of the contract (unchecked, checked, indeterminate, disabled; focus is shown by
// tabbing into any story; invalid and touched are form states with no look of their own), React and Angular side by
// side. The labels are neutral story data: the checkbox has no built-in text.
const meta: Meta = { title: 'Components/Checkbox' };
export default meta;

const caption = { fontFamily: 'var(--font-family-code)', color: 'var(--color-text-secondary)' } as const;
const group = { display: 'grid', justifyItems: 'start', gap: 'var(--space-2)' } as const;

function Pair(props: CheckboxProps) {
  const { checked, ...reactProps } = props;
  return (
    <div style={{ display: 'flex', alignItems: 'start', gap: 'var(--space-5)' }}>
      <div style={group}>
        <span style={caption}>React</span>
        <Checkbox {...reactProps} defaultChecked={checked} />
      </div>
      <div style={group}>
        <span style={caption}>Angular</span>
        <AngularComponent component={BdsCheckbox} inputs={{ ...props }} />
      </div>
    </div>
  );
}

const story = (props: CheckboxProps): StoryObj => ({ render: () => <Pair {...props} /> });

export const Unchecked = story({ label: 'Option' });
export const Checked = story({ label: 'Option', checked: true });
export const Indeterminate = story({ label: 'Option', indeterminate: true });
export const Disabled = story({ label: 'Option', disabled: true });
export const DisabledChecked = story({ label: 'Option', checked: true, disabled: true });

export const RequiredAndTouched: StoryObj = { render: () => <RequiredFieldExample field="checkbox" /> };
