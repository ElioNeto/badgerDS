import 'spike-a-lit/input';
import type { BdsInput } from 'spike-a-lit/input';
import { createElement, forwardRef, useCallback, useLayoutEffect, useRef, type HTMLAttributes } from 'react';
import { setRef, useNativeEvent } from '../internal.js';

export type { BdsInput };
/** Event whose `target` is the custom element, so `event.target.value` works as on a native input. */
export type BdsInputEvent = Event & { target: BdsInput; currentTarget: BdsInput };

export type InputProps = Omit<HTMLAttributes<BdsInput>, 'onChange' | 'onInput' | 'onBlur' | 'onFocus' | 'defaultValue' | 'children'> & {
  /** Controlled value. When set, the component writes it to the element on every render. */
  value?: string;
  /** Uncontrolled initial value; also what a form reset goes back to. */
  defaultValue?: string;
  name?: string;
  type?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  /** Fires on every keystroke (the `input` event), like React's onChange on a native input. */
  onChange?: (event: BdsInputEvent) => void;
  onInput?: (event: BdsInputEvent) => void;
  /** Fires on the native `change` event (commit on blur or Enter). */
  onCommit?: (event: BdsInputEvent) => void;
  onBlur?: (event: BdsInputEvent) => void;
  onFocus?: (event: BdsInputEvent) => void;
};

export const Input = forwardRef<BdsInput, InputProps>(function Input(props, forwardedRef) {
  const { value, defaultValue, name, type, placeholder, required, disabled, onChange, onInput, onCommit, onBlur, onFocus, ...rest } = props;
  const el = useRef<BdsInput | null>(null);
  const ref = useCallback(
    (node: BdsInput | null) => {
      el.current = node;
      setRef(forwardedRef, node);
    },
    [forwardedRef],
  );

  // Properties, not attributes: the element owns its state and the wrapper only pushes what React owns.
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    if (name !== undefined) node.name = name;
    if (type !== undefined) node.type = type;
    if (placeholder !== undefined) node.placeholder = placeholder;
    node.required = !!required;
    node.disabled = !!disabled;
  });
  // uncontrolled: seed once, and keep defaultValue current for form reset
  useLayoutEffect(() => {
    const node = el.current;
    if (!node || defaultValue === undefined) return;
    node.defaultValue = defaultValue;
    if (value === undefined && node.value === '') node.value = defaultValue;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultValue]);
  // controlled: React state is the source of the value
  useLayoutEffect(() => {
    const node = el.current;
    if (node && value !== undefined && node.value !== value) node.value = value;
  });

  useNativeEvent<BdsInputEvent>(el, 'input', (e) => {
    onChange?.(e);
    onInput?.(e);
  });
  useNativeEvent<BdsInputEvent>(el, 'change', onCommit);
  useNativeEvent<BdsInputEvent>(el, 'blur', onBlur);
  useNativeEvent<BdsInputEvent>(el, 'focus', onFocus);

  return createElement('bds-input', { ...rest, ref });
});
