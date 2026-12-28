import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsMenu } from '@teamcode/badgerds-angular';
import { Menu, type MenuProps } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Components/Menu' };
export default meta;
const items = [{ value: 'edit', label: 'Edit' }, { value: 'duplicate', label: 'Duplicate', disabled: true }, { value: 'archive', label: 'Archive' }];
function Pair(props: Readonly<MenuProps>) {
  const [selected, setSelected] = useState('');
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
    <section><h3>React</h3><Menu {...props} onSelect={setSelected} /><p>Selected: {selected}</p></section>
    <section><h3>Angular</h3><AngularComponent component={BdsMenu} inputs={props} /></section>
  </div>;
}
export const Default: StoryObj = { render: () => <Pair label="Actions" items={items} /> };
