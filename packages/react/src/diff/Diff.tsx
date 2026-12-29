import type { DiffLabels, DiffView } from './types.js';
import './diff.css';

export interface DiffProps { label: string; labels: DiffLabels; view: DiffView }

export function Diff({ label, labels, view }: Readonly<DiffProps>) {
  return <figure className="bds-diff">
    <figcaption>{label}</figcaption>
    {view.state === 'ready' && view.changes.length > 0
      ? view.changes.map((change, index) => {
          const kind = change.added ? 'added' : change.removed ? 'removed' : 'unchanged';
          return <div key={index} className="bds-diff__block" data-change={kind}>
            <span>{labels[kind]}</span><pre className="bds-diff__text"><code>{change.value}</code></pre>
          </div>;
        })
      : <p role="status">{view.state === 'ready' ? labels.empty : view.message}</p>}
  </figure>;
}
