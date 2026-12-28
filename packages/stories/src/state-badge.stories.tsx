import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsStateBadge } from '@teamcode/badgerds-angular';
import { StateBadge, type AgentState, type StateBadgeProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';

// State badge: one story per state of the contract (the six agent states), React and Angular side by side. The labels
// are neutral story data; the badge itself has no built-in text.
const meta: Meta = { title: 'Components/State badge' };
export default meta;

const caption = { fontFamily: 'var(--font-family-code)', color: 'var(--color-text-secondary)' } as const;

function Pair(props: StateBadgeProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: 'var(--space-3) var(--space-5)', alignItems: 'center' }}>
      <span style={caption}>React</span>
      <span>
        <StateBadge {...props} />
      </span>
      <span style={caption}>Angular</span>
      <span>
        <AngularComponent component={BdsStateBadge} inputs={{ ...props }} />
      </span>
    </div>
  );
}

const story = (state: AgentState, label: string): StoryObj => ({ render: () => <Pair state={state} label={label} /> });

export const Running = story('running', 'Running');
export const AwaitingApproval = story('awaiting-approval', 'Awaiting approval');
export const Denied = story('denied', 'Denied');
export const LimitReached = story('limit-reached', 'Limit reached');
export const Done = story('done', 'Done');
export const AccountSwitched = story('account-switched', 'Account switched');
