import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { items, navigationVisualSuite, tabs } from '../../../contract/visual/navigation-suite';
import { Menu, Tabs } from '../../src';

navigationVisualSuite(async (host, kind) => {
  const root = createRoot(host);
  flushSync(() => root.render(kind === 'tabs' ? createElement(Tabs, { label: 'Sections', tabs }) : createElement(Menu, { label: 'Actions', items })));
  return () => root.unmount();
});
