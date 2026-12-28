import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsBanner } from '@teamcode/badgerds-angular';
import { Banner } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';
import { FeedbackExample } from './feedback-examples';
const meta: Meta = { title: 'Components/Banner' };
export default meta;
export const Informational: StoryObj = { render: () => <div style={{ display: 'flex', gap: 'var(--space-5)' }}>
  <section><h3>React</h3><Banner message="Your changes are saved" /></section>
  <section><h3>Angular</h3><AngularComponent component={BdsBanner} inputs={{ message: 'Your changes are saved' }} /></section>
</div> };
export const ErrorBanner: StoryObj = { render: () => <FeedbackExample kind="banner" /> };
