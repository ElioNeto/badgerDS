import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsSwitch } from '@teamcode/badgerds-angular';
import { Switch, type SwitchProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';
import { RequiredFieldExample } from './required-field';

// Switch: one story per visual state of the contract (off, on, disabled; focus is shown by
// tabbing into any story; invalid and touched are form states with no look of their own), React and Angular side by
// side. The labels are neutral story data: the switch has no built-in text.
const meta: Meta = { title: 'Components/Switch' };
export default meta;

const caption = { fontFamily: 'var(--font-family-code)', color: 'var(--color-text-secondary)' } as const;
const group = { display: 'grid', justifyItems: 'start', gap: 'var(--space-2)' } as const;

function Pair(props: SwitchProps) {
  const { checked, ...reactProps } = props;
  return (
    <div style={{ display: 'flex', alignItems: 'start', gap: 'var(--space-5)' }}>
      <div style={group}>
        <span style={caption}>React</span>
        <Switch {...reactProps} defaultChecked={checked} />
      </div>
      <div style={group}>
        <span style={caption}>Angular</span>
        <AngularComponent component={BdsSwitch} inputs={{ ...props }} />
      </div>
    </div>
  );
}

const story = (props: SwitchProps): StoryObj => ({ render: () => <Pair {...props} /> });

export const Off = story({ label: 'Option' });
export const On = story({ label: 'Option', checked: true });
export const Disabled = story({ label: 'Option', disabled: true });
export const DisabledOn = story({ label: 'Option', checked: true, disabled: true });

export const RequiredAndTouched: StoryObj = { render: () => <RequiredFieldExample field="switch" /> };
