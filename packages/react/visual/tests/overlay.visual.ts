import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { overlayVisualSuite } from '../../../contract/visual/overlay-suite';
import { DialogExample, TooltipExample } from '../overlay-fixture';

overlayVisualSuite(async (host, kind) => {
  const root = createRoot(host);
  flushSync(() => root.render(kind === 'tooltip'
    ? createElement(TooltipExample)
    : createElement(DialogExample)));
  return () => root.unmount();
});
