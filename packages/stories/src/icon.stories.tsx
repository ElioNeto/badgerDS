import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsIcon } from '@teamcode/badgerds-angular';
import { ICON_NAMES, Icon, type IconProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';

// Icon: every state of the contract (decorative, labelled, the three sizes), React and Angular side by side.
const meta: Meta = { title: 'Components/Icon' };
export default meta;

const cell = { display: 'flex', alignItems: 'center', gap: 'var(--space-3)' } as const;
const caption = { fontFamily: 'var(--font-family-code)', color: 'var(--color-text-secondary)' } as const;

function Pair(props: IconProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: 'var(--space-3) var(--space-5)', alignItems: 'center' }}>
      <span style={caption}>React</span>
      <Icon {...props} />
      <span style={caption}>Angular</span>
      <AngularComponent component={BdsIcon} inputs={{ ...props }} />
    </div>
  );
}

export const Decorative: StoryObj = { render: () => <Pair name="check" size="md" /> };

export const Labelled: StoryObj = { render: () => <Pair name="info" label="Information" size="md" /> };

export const Sizes: StoryObj = {
  render: () => (
    <div style={cell}>
      {(['sm', 'md', 'lg'] as const).map((size) => (
        <Pair key={size} name="search" size={size} />
      ))}
    </div>
  ),
};

export const AllGlyphs: StoryObj = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: 'var(--space-3) var(--space-5)', alignItems: 'center' }}>
      {ICON_NAMES.map((name) => [
        <span key={`${name}-caption`} style={caption}>
          {name}
        </span>,
        <Icon key={`${name}-react`} name={name} size="md" />,
        <AngularComponent key={`${name}-angular`} component={BdsIcon} inputs={{ name, size: 'md' }} />,
      ])}
    </div>
  ),
};
