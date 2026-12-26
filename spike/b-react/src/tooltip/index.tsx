import { Children, cloneElement, useEffect, useId, useState, type HTMLAttributes, type ReactElement } from 'react';
import '../styles.js';

export type TooltipProps = Omit<HTMLAttributes<HTMLSpanElement>, 'content'> & {
  content: string;
  /** The trigger: a single focusable element. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
};

export function Tooltip({ content, children, className, ...rest }: TooltipProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  // Esc hides the tooltip and is not seen by anything else (an enclosing dialog stays open).
  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setVisible(false);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [visible]);

  const trigger = Children.only(children);
  const own = trigger.props['aria-describedby'];
  return (
    <span
      {...rest}
      className={className ? `bds-tooltip ${className}` : 'bds-tooltip'}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
    >
      {cloneElement(trigger, { 'aria-describedby': own ? `${own} ${id}` : id })}
      <span id={id} role="tooltip" hidden={!visible} className="bds-tooltip-bubble">
        {content}
      </span>
    </span>
  );
}
