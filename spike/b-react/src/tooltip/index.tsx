import { Children, cloneElement, useEffect, useId, useRef, useState, type HTMLAttributes, type ReactElement } from 'react';
import '../styles.js';

export type TooltipProps = Omit<HTMLAttributes<HTMLSpanElement>, 'content'> & {
  content: string;
  /** The trigger: a single focusable element. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
};

export function Tooltip({ content, children, className, onFocus, onBlur, onMouseEnter, onMouseLeave, ...rest }: TooltipProps) {
  const id = useId();
  const wrapper = useRef<HTMLSpanElement | null>(null);
  // Focus and hover are independent: the tooltip stays while either holds, hides when both are gone.
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const visible = focused || hovered;

  // Esc dismisses an open tooltip, but only for a key pressed in the trigger context (focus inside the
  // wrapper); there it is not seen by anything else, so an enclosing dialog stays open.
  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !(event.target instanceof Node) || !wrapper.current?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      setFocused(false);
      setHovered(false);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [visible]);

  const trigger = Children.only(children);
  const own = trigger.props['aria-describedby'];
  return (
    <span
      {...rest}
      ref={wrapper}
      className={className ? `bds-tooltip ${className}` : 'bds-tooltip'}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      onMouseEnter={(e) => {
        setHovered(true);
        onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setHovered(false);
        onMouseLeave?.(e);
      }}
    >
      {cloneElement(trigger, { 'aria-describedby': own ? `${own} ${id}` : id })}
      <span id={id} role="tooltip" hidden={!visible} className="bds-tooltip-bubble">
        {content}
      </span>
    </span>
  );
}
