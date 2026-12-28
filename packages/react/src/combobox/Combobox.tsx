import { createElement, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEventHandler, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { inputResetTag, onInputReset } from '../input/input-reset.js';
import type { SelectOption } from '../select/index.js';
import './combobox.css';

export interface ComboboxProps {
  label: string;
  options: readonly SelectOption[];
  noResultsText: string;
  filter?: (query: string, option: SelectOption) => boolean;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  onChanged?: (value: string) => void;
  onBlur?: FocusEventHandler<HTMLInputElement>;
}

const byLabel = (query: string, option: SelectOption) => option.label.toLowerCase().includes(query.toLowerCase());

function navigationIndex(key: string, current: number, count: number) {
  switch (key) {
    case 'Home': return 0;
    case 'End': return count - 1;
    case 'ArrowDown': return Math.min(current + 1, count - 1);
    case 'ArrowUp': return current < 0 ? count - 1 : Math.max(current - 1, 0);
    default: return undefined;
  }
}

type Popup = { query: string | null; active: string | null };
const initialPopup: Popup = { query: null, active: null };

export function Combobox({
  label, options, noResultsText, filter = byLabel, placeholder, value, defaultValue = '',
  name, disabled, required, onChanged, onBlur,
}: Readonly<ComboboxProps>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const submission = useRef<HTMLInputElement>(null);
  const resetMarker = useRef<HTMLElement>(null);
  const [localValue, setLocalValue] = useState(defaultValue);
  const [popup, setPopup] = useState<Popup | null>(null);
  const open = !disabled && popup !== null;
  const committed = value ?? localValue;
  const selected = options.find(option => option.value === committed && !option.disabled);
  const query = open ? popup.query : null;
  const text = query ?? selected?.label ?? '';
  const matches = query === null ? options : options.filter(option => filter(query, option));
  const activeIndex = open ? matches.findIndex(option => option.value === popup.active && !option.disabled) : -1;
  const optionId = (index: number) => `${id}-option-${index}`;
  const activeId = activeIndex < 0 ? undefined : optionId(activeIndex);
  const submitted = selected?.value ?? '';
  const missing = Boolean(required && !submitted);
  const resetValue = options.find(option => option.value === (value ?? defaultValue) && !option.disabled)?.value ?? '';

  // The editable field owns validation and focus. A separate native field submits only the committed value.
  useLayoutEffect(() => {
    submission.current!.value = submitted;
    const field = input.current!;
    let message = '';
    if (missing && text) {
      const empty = field.ownerDocument.createElement('input');
      empty.required = true;
      message = empty.validationMessage;
    }
    field.setCustomValidity(message);
  }, [submitted, missing, text]);

  useLayoutEffect(() => {
    if (activeId) input.current?.ownerDocument.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  useEffect(() => { setPopup(null); }, [disabled, value]);
  useLayoutEffect(() => {
    // The marker runs during the browser's reset default action, after both fields reset.
    // Finish rendering here so even an immediate requestSubmit sees the restored constraints.
    return onInputReset(resetMarker.current!, () => flushSync(() => {
      setLocalValue(defaultValue);
      setPopup(null);
    }));
  }, [defaultValue]);

  function commit(option: SelectOption) {
    if (disabled || option.disabled) return;
    if (value === undefined) setLocalValue(option.value);
    setPopup(null);
    if (option.value !== committed) onChanged?.(option.value);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (open && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      setPopup({ query, active: null });
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (open && event.key === 'Escape') {
      event.preventDefault();
      setPopup(null);
      return;
    }
    if (open && event.key === 'Enter') {
      event.preventDefault();
      if (activeIndex >= 0) commit(matches[activeIndex]);
      return;
    }
    if (!open && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const enabled = matches.filter(option => !option.disabled);
    const index = enabled.findIndex(option => option.value === popup?.active);
    const next = navigationIndex(event.key, index, enabled.length);
    if (next === undefined) return;
    event.preventDefault();
    setPopup({ query, active: enabled[next]?.value ?? null });
  }

  return (
    <div className="bds-combobox">
      <label className="bds-combobox__label" htmlFor={id}>{label}</label>
      <span className="bds-focus-room">
        <input ref={input} id={id} type="text" role="combobox" autoComplete="off"
          className="bds-combobox__control bds-control bds-focus"
          aria-expanded={open} aria-controls={open ? `${id}-list` : undefined}
          aria-autocomplete="list" aria-activedescendant={activeId} aria-required={required || undefined}
          value={text} placeholder={placeholder} disabled={disabled} required={missing}
          onKeyDown={keyDown} onClick={() => setPopup(current => current ?? initialPopup)}
          onChange={event => setPopup({ query: event.currentTarget.value, active: null })}
          onBlur={event => { setPopup(null); onBlur?.(event); }} />
      </span>
      <input ref={submission} hidden name={name} disabled={disabled} defaultValue={resetValue} />
      {open && <ul role="listbox" aria-label={label} id={`${id}-list`} className="bds-combobox__listbox">
        {matches.map((option, index) => (
          <li role="option" key={option.value} id={optionId(index)} data-value={option.value}
            className="bds-combobox__option" data-active={index === activeIndex || undefined}
            aria-selected={index === activeIndex} aria-disabled={option.disabled || undefined}
            onMouseDown={event => event.preventDefault()} onClick={() => commit(option)}
            onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') commit(option); }}>
            {option.label}
          </li>
        ))}
      </ul>}
      <div className="bds-combobox__status" aria-live="polite">{open && !matches.length ? noResultsText : ''}</div>
      {createElement(inputResetTag, { hidden: true, ref: resetMarker })}
    </div>
  );
}
