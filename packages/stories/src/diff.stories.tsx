import type { Meta, StoryObj } from '@storybook/react-vite';
import { BdsDiff } from '@teamcode/badgerds-angular';
import { Diff, type DiffView } from '@teamcode/badgerds-react';
import { diffLines } from 'diff';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Composites/Diff' };
export default meta;
const labels = { added: 'Added', removed: 'Removed', unchanged: 'Unchanged', empty: 'No changes' };

function example(view: DiffView): StoryObj {
  const label = 'preview.txt';
  return { render: () => <>
    <h3>React</h3><Diff label={label} labels={labels} view={view} />
    <h3>Angular</h3><AngularComponent component={BdsDiff} inputs={{ label, labels, view }} />
  </> };
}

export const Changes = example({ state: 'ready', changes: diffLines('Preview\nDraft\n', 'Preview\nReady for review\n') });
export const LiteralText = example({ state: 'ready', changes: diffLines('Open preview', '<a href="javascript:void(0)">Open preview</a>') });
export const Loading = example({ state: 'loading', message: 'Loading comparison…' });
export const Empty = example({ state: 'empty', message: 'No changes to display.' });
export const error = example({ state: 'error', message: 'The comparison could not be loaded.' });
export const Limit = example({ state: 'limit', message: 'The comparison exceeds the preview limit.' });
