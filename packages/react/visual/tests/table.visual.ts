import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { tableProps, tableVisualSuite } from '../../../contract/visual/table-suite';
import { Table } from '../../src';

tableVisualSuite(async host => {
  const root = createRoot(host);
  flushSync(() => root.render(createElement(Table, tableProps)));
  return () => root.unmount();
});
