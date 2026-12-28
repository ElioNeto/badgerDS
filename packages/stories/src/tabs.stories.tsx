import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsTabs } from '@teamcode/badgerds-angular';
import { Tabs, type TabsProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Components/Tabs' };
export default meta;
const tabs = [
  { value: 'overview', label: 'Overview', content: 'Overview of the project.' },
  { value: 'activity', label: 'Activity', content: 'Recent activity appears here.' },
  { value: 'settings', label: 'Settings', content: 'Configure your preferences.' },
];
function Pair(props: Readonly<TabsProps>) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
    <section><h3>React</h3><Tabs {...props} /></section>
    <section><h3>Angular</h3><AngularComponent component={BdsTabs} inputs={props} /></section>
  </div>;
}
export const Automatic: StoryObj = { render: () => <Pair label="Sections" tabs={tabs} /> };
export const Manual: StoryObj = { render: () => <Pair label="Sections" tabs={tabs} activation="manual" /> };
