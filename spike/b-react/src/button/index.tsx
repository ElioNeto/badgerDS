import { forwardRef, type ButtonHTMLAttributes } from 'react';
import '../styles.js';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

/** A native button: type, form ownership, submitter and fieldset-disabled all come from the platform. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, ...rest }, ref) {
  return <button {...rest} ref={ref} className={className ? `bds-button ${className}` : 'bds-button'} />;
});
