import { createContext, useContext, useId, useMemo, type FocusEvent, type ReactNode } from 'react';
import './radio-group.css';

interface Group {
  name: string;
  /** `undefined` when the group is uncontrolled. */
  value: string | null | undefined;
  defaultValue: string | null | undefined;
  required: boolean | undefined;
  onChanged: ((value: string) => void) | undefined;
}

const GroupContext = createContext<Group | null>(null);

export interface RadioGroupProps {
  /** Visible legend and accessible name of the group. The group has no built-in text. */
  label: string;
  /** Value of the checked radio (`null`: none), controlled: pass `onChanged` and update it. Leave it out for an uncontrolled group. */
  value?: string | null;
  /** Initial value of an uncontrolled group; a form reset restores it. */
  defaultValue?: string | null;
  /** Native name of every radio, submitted as name=value. Generated when absent or empty. */
  name?: string;
  /** Disables the whole group (native disabled fieldset): no radio is focusable, submitted or validated. */
  disabled?: boolean;
  /** A radio must be selected (native constraint validation). */
  required?: boolean;
  /** The user selected a radio; its value. */
  onChanged?: (value: string) => void;
  /** Focus left the group (not moving between its radios): what a form library marks as touched. */
  onBlur?: (event: FocusEvent<HTMLFieldSetElement>) => void;
  /** The `Radio` children. */
  children?: ReactNode;
}

/**
 * A native fieldset with role="radiogroup", named by its legend. Its radios share one native name, so the browser gives
 * the APG Radio Group keyboard: Tab enters on the checked radio, the arrows move focus and selection, Space selects.
 */
export function RadioGroup({ label, value, defaultValue, name, disabled, required, onChanged, onBlur, children }: Readonly<RadioGroupProps>) {
  const generated = useId();
  const group = useMemo<Group>(() => ({ name: name || generated, value, defaultValue, required, onChanged }), [name, generated, value, defaultValue, required, onChanged]);
  return (
    <fieldset
      className="bds-radio-group"
      role="radiogroup"
      aria-required={required || undefined}
      disabled={disabled}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.(event);
      }}
    >
      <legend className="bds-radio-group__label">{label}</legend>
      <GroupContext.Provider value={group}>{children}</GroupContext.Provider>
    </fieldset>
  );
}

export interface RadioProps {
  /** The value the group takes when this radio is checked. */
  value: string;
  /** Visible label and accessible name. The radio has no built-in text. */
  label: string;
  /** Disables this radio only; the arrows skip it. */
  disabled?: boolean;
}

/** One native radio of a `RadioGroup`, with its label. */
export function Radio({ value, label, disabled }: Readonly<RadioProps>) {
  const group = useContext(GroupContext);
  if (!group) throw new Error('Radio must be inside a RadioGroup');
  const controlled = group.value !== undefined;
  return (
    <label className="bds-radio">
      <span className="bds-focus-room bds-radio__box">
        <input
          type="radio"
          className="bds-radio__input bds-control bds-focus"
          name={group.name}
          value={value}
          checked={controlled ? group.value === value : undefined}
          defaultChecked={controlled ? undefined : group.defaultValue === value}
          disabled={disabled}
          required={group.required}
          onChange={(event) => {
            if (event.currentTarget.checked) group.onChanged?.(value);
          }}
        />
        <svg className="bds-radio__dot" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <circle cx="8" cy="8" r="4" />
        </svg>
      </span>
      <span className="bds-radio__label">{label}</span>
    </label>
  );
}
