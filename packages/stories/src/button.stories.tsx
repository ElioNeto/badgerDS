import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsButton } from '@teamcode/badgerds-angular';
import { Button, type ButtonProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';

// Button: one story per state of the contract (variants, sizes, disabled, loading; focus is shown by tabbing into any
// story), React and Angular side by side. The labels are neutral story data: the button has no built-in text.
const meta: Meta = { title: 'Components/Button' };
export default meta;

const caption = { fontFamily: 'var(--font-family-code)', color: 'var(--color-text-secondary)' } as const;
const group = { display: 'grid', justifyItems: 'start', gap: 'var(--space-2)' } as const;

function Pair(props: ButtonProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'start', gap: 'var(--space-5)' }}>
      <div style={group}>
        <span style={caption}>React</span>
        <Button {...props} />
      </div>
      <div style={group}>
        <span style={caption}>Angular</span>
        <AngularComponent component={BdsButton} inputs={{ ...props }} />
      </div>
    </div>
  );
}

const story = (props: ButtonProps): StoryObj => ({ render: () => <Pair {...props} /> });

export const Primary = story({ label: 'Save', variant: 'primary' });
export const Secondary = story({ label: 'Cancel', variant: 'secondary' });
export const SizeSmall = story({ label: 'Save', size: 'sm' });
export const SizeMedium = story({ label: 'Save', size: 'md' });
export const Disabled = story({ label: 'Save', disabled: true });
export const Loading = story({ label: 'Save', loading: true });
