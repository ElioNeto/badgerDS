import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsSkeleton } from '@teamcode/badgerds-angular';
import { Skeleton, type SkeletonProps } from '@teamcode/badgerds-react';
import { AngularComponent } from './angular';
const meta: Meta = { title: 'Components/Skeleton' };
export default meta;
const story = (shape: SkeletonProps['shape']): StoryObj => ({ render: () => <div style={{ display: 'flex', gap: 'var(--space-5)' }}>
  <section><h3>React</h3><Skeleton label="Loading content" shape={shape} /></section>
  <section><h3>Angular</h3><AngularComponent component={BdsSkeleton} inputs={{ label: 'Loading content', shape }} /></section>
</div> });
export const Text = story('text');
export const Rectangle = story('rectangle');
export const Circle = story('circle');
