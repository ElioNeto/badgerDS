import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { overlayVisualSuite } from '../../../contract/visual/overlay-suite';
import { Dialog, Tooltip } from '../../src';

function DialogExample() {
  const [open, setOpen] = useState(false);
  return createElement('div', null, createElement('button', { onClick: () => setOpen(true) }, 'Open'),
    createElement(Dialog, { open, labelledBy: 'visual-react-title', onCloseRequested: () => setOpen(false),
      children: createElement('div', null, createElement('h2', { id: 'visual-react-title' }, 'Example dialog'), createElement('button', { onClick: () => setOpen(false) }, 'Close')) }));
}
overlayVisualSuite(async (host, kind) => {
  const root = createRoot(host);
  flushSync(() => root.render(kind === 'tooltip'
    ? createElement(Tooltip, { content: 'Helpful text', children: createElement('button', { 'aria-describedby': undefined }, 'Help') })
    : createElement(DialogExample)));
  return () => root.unmount();
});
