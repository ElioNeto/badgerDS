import { Children, cloneElement, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import './tooltip.css';

export interface TooltipProps {
  content: string;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

export function Tooltip({ content, placement = 'top', children }: Readonly<TooltipProps>) {
  const id = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if ((!focused && !hovered) || dismissed) { setVisible(false); return; }
    const duration = getComputedStyle(wrapper.current!).getPropertyValue('--bds-motion-duration').trim();
    const ms = duration.endsWith('ms') ? Number.parseFloat(duration) : Number.parseFloat(duration) * 1000;
    const timer = setTimeout(() => setVisible(true), Number.isFinite(ms) ? Math.max(0, ms) : 0);
    return () => clearTimeout(timer);
  }, [focused, hovered, dismissed]);
  useEffect(() => {
    if (!visible) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (!hovered && (!(event.target instanceof Node) || !wrapper.current?.contains(event.target)))) return;
      event.preventDefault(); event.stopPropagation(); setDismissed(true);
    };
    document.addEventListener('keydown', dismiss, true);
    return () => document.removeEventListener('keydown', dismiss, true);
  }, [visible, hovered]);
  const trigger = Children.only(children);
  const describedBy = trigger.props['aria-describedby'];
  return <span ref={wrapper} className="bds-tooltip" data-placement={placement}
    onFocus={() => { setDismissed(false); setFocused(true); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onMouseEnter={() => { setDismissed(false); setHovered(true); }} onMouseLeave={() => setHovered(false)}>
    {cloneElement(trigger, { 'aria-describedby': describedBy ? `${describedBy} ${id}` : id })}
    <span id={id} role="tooltip" className="bds-tooltip__bubble" hidden={!visible}>{content}</span>
  </span>;
}
