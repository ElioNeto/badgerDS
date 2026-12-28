import { useState } from 'react';
import { Dialog, Tooltip } from '../src';

export function DialogExample() {
  const [open, setOpen] = useState(false);
  return <div><button onClick={() => setOpen(true)}>Open</button>
    <Dialog open={open} labelledBy="visual-react-title" onCloseRequested={() => setOpen(false)}>
      <div><h2 id="visual-react-title">Example dialog</h2><button onClick={() => setOpen(false)}>Close</button></div>
    </Dialog></div>;
}
export function TooltipExample() {
  return <Tooltip content="Helpful text"><button>Help</button></Tooltip>;
}
