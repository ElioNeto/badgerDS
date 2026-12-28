import './skeleton.css';
export interface SkeletonProps { label: string; shape?: 'text' | 'rectangle' | 'circle' }
export function Skeleton({ label, shape = 'text' }: Readonly<SkeletonProps>) {
  return <div className="bds-skeleton" role="group" aria-label={label} aria-busy="true">
    <span className="bds-skeleton__shape" data-shape={shape} aria-hidden="true" />
  </div>;
}
