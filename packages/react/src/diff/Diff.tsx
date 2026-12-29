import type { DiffLabels, DiffView } from './types.js';
import './diff.css';

export interface DiffProps { label: string; labels: DiffLabels; view: DiffView }

export function Diff({ label, labels, view }: Readonly<DiffProps>) {
  let content;
  if (view.state === 'ready' && view.changes.length) {
    const usedIds = new Set<string>();
    const occurrences = new Map<string, number>();
    content = view.changes.map(change => {
      let kind: 'added' | 'removed' | 'unchanged' = 'unchanged';
      if (change.added) kind = 'added';
      else if (change.removed) kind = 'removed';
      let key: string;
      if (change.id !== undefined && !usedIds.has(change.id)) {
        usedIds.add(change.id);
        key = 'id:' + change.id;
      } else {
        const signature = kind + ':' + change.value;
        const ordinal = occurrences.get(signature) ?? 0;
        occurrences.set(signature, ordinal + 1);
        key = ordinal + ':' + signature;
      }
      return <div key={key} className="bds-diff__block" data-change={kind}>
        <span>{labels[kind]}</span><pre className="bds-diff__text"><code>{change.value}</code></pre>
      </div>;
    });
  } else {
    content = <p><output>{view.state === 'ready' ? labels.empty : view.message}</output></p>;
  }
  return <figure className="bds-diff">
    <figcaption>{label}</figcaption>
    {content}
  </figure>;
}
