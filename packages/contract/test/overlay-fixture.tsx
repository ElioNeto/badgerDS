import { useState } from 'react';
import { Dialog } from '../../react/src/dialog';
import { Menu } from '../../react/src/menu';
import { Tooltip } from '../../react/src/tooltip';

export function ReactFixture({ modal }: Readonly<{ modal: boolean }>) {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return <div>
    <button type="button" data-open onClick={() => setOuter(true)}>Open</button>
    <Menu label="Actions" items={[{ value: 'open', label: 'Open dialog' }]} onSelect={() => setOuter(true)} />
    <Dialog open={outer} modal={modal} labelledBy="react-outer" onCloseRequested={() => setOuter(false)}>
      <h2 id="react-outer">Outer</h2>
      <Tooltip content="Helpful text"><button type="button" data-help>Help</button></Tooltip>
      <button type="button" data-nested onClick={() => setInner(true)}>Nested</button>
      <button type="button" data-last onClick={() => setOuter(false)}>Close</button>
      <Dialog open={inner} labelledBy="react-inner" onCloseRequested={() => setInner(false)}>
        <h2 id="react-inner">Inner</h2><button type="button" onClick={() => setInner(false)}>Close inner</button>
      </Dialog>
    </Dialog>
  </div>;
}
