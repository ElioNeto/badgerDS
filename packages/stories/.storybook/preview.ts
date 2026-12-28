// The Angular package is built in partial compilation mode: @angular/compiler links it at run time, and it must load
// before any story module imports an Angular component.
import '@angular/compiler';
import type { Preview } from '@storybook/react-vite';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';

const preview: Preview = {
  parameters: { layout: 'centered' },
};

export default preview;
