import { useEffect, useRef, useState } from 'react';
import './toast.css';

export interface Toast { id: string; message: string; durationMs?: number | null; actionLabel?: string }
export interface ToastRegionProps {
  toasts: readonly Toast[];
  politeness?: 'polite' | 'assertive';
  autoDismiss?: boolean;
  onDismiss?: (id: string) => void;
  onAction?: (id: string) => void;
}

function minimumDuration(element: HTMLElement): number {
  const value = getComputedStyle(element).getPropertyValue('--toast-min-duration').trim();
  const parsed = Number.parseFloat(value);
  const milliseconds = value.endsWith('ms') ? parsed : parsed * 1000;
  return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : 5000;
}

function ToastItem({ toast, autoDismiss, onDismiss, onAction }: Readonly<{ toast: Toast; autoDismiss: boolean; onDismiss?: (id: string) => void; onAction?: (id: string) => void }>) {
  const node = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  useEffect(() => {
    if (hovered || focused || !autoDismiss || !onDismiss || toast.durationMs === null) return;
    const minimum = minimumDuration(node.current!);
    const requested = Number.isFinite(toast.durationMs) ? toast.durationMs! : minimum;
    const timer = setTimeout(() => dismiss.current?.(toast.id), Math.min(2147483647, Math.max(minimum, requested)));
    return () => clearTimeout(timer);
  }, [hovered, focused, toast.id, toast.message, toast.durationMs, autoDismiss, Boolean(onDismiss)]);
  return <div ref={node} className="bds-toast" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <span>{toast.message}</span>
    {toast.actionLabel && <span className="bds-focus-room"><button type="button" className="bds-focus" onClick={() => onAction?.(toast.id)}>{toast.actionLabel}</button></span>}
  </div>;
}

/** Keep the region mounted and update its items so assistive technology observes additions. */
export function ToastRegion({ toasts, politeness = 'polite', autoDismiss = false, onDismiss, onAction }: Readonly<ToastRegionProps>) {
  return <div className="bds-toast-region" aria-live={politeness} aria-relevant="additions" aria-atomic="false">
    {toasts.map(toast => <ToastItem key={toast.id} toast={toast} autoDismiss={autoDismiss} onDismiss={onDismiss} onAction={onAction} />)}
  </div>;
}
