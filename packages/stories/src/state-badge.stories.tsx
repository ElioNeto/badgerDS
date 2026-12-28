import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsStateBadge } from '@teamcode/badgerds-angular';
import { StateBadge, type AgentState, type StateBadgeProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';

// State badge: one story per state of the contract (the six agent states), React and Angular side by side, each badge
// under its own legend. The labels are neutral story data: the badge has no built-in text, and giving each state a
// visible, non-empty label distinct from the other states is the consumer's obligation (contract, prop `label`).
const meta: Meta = { title: 'Components/State badge' };
export default meta;

const caption = { fontFamily: 'var(--font-family-code)', color: 'var(--color-text-secondary)' } as const;
const group = { display: 'grid', justifyItems: 'start', gap: 'var(--space-2)' } as const;

function Pair(props: StateBadgeProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'start', gap: 'var(--space-5)' }}>
      <div style={group}>
        <span style={caption}>React</span>
        <StateBadge {...props} />
      </div>
      <div style={group}>
        <span style={caption}>Angular</span>
        <AngularComponent component={BdsStateBadge} inputs={{ ...props }} />
      </div>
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
