import type { Preview } from '@storybook/react-vite';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';

const preview: Preview = {
  parameters: { layout: 'centered' },
};

export default preview;
