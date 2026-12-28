import { Component, createRef, type FocusEventHandler } from 'react';
import './select.css';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  label: string;
  options: readonly SelectOption[];
  placeholder?: string;
  /** A missing or unmatched value shows the empty choice. Without an authored placeholder
   * (including an empty-valued first option), this submits no entry and fails native required. */
  value?: string;
  /** Initial uncontrolled choice and native reset default, with the same matching rules as value. */
  defaultValue?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  onChanged?: (value: string) => void;
  onBlur?: FocusEventHandler<HTMLSelectElement>;
}

class NativeSelect extends Component<SelectProps> {
  private readonly field = createRef<HTMLSelectElement>();

  // Capture the live DOM choice before React moves/removes option nodes. Native form.reset()
  // restores defaultSelected synchronously, even when a form's reset event does not bubble.
  override getSnapshotBeforeUpdate(): string | null | undefined {
    const option = this.field.current?.selectedOptions[0];
    if (!option || option.defaultSelected) return null;
    return option.hidden ? undefined : option.value;
  }

  override componentDidMount(): void { this.syncSelection(null); }

  override componentDidUpdate(_previous: SelectProps, _state: unknown, edit: string | null | undefined): void {
    this.syncSelection(edit);
  }

  private indexFor(value: string | undefined): number {
    const { options, placeholder } = this.props;
    if (placeholder !== undefined && value === '') return 0;
    const match = options.findIndex(option => option.value === value);
    return match < 0 ? 0 : match + Number(placeholder !== undefined || options[0]?.value !== '');
  }

  private syncSelection(edit: string | null | undefined): void {
    const field = this.field.current!;
    const { value, defaultValue } = this.props;
    const resetIndex = this.indexFor(value ?? defaultValue);
    for (const option of field.options) {
      const reset = option.index === resetIndex;
      if (option.defaultSelected !== reset) option.defaultSelected = reset;
    }
    const selected = value !== undefined || edit === null ? resetIndex : this.indexFor(edit);
    if (field.selectedIndex !== selected) field.selectedIndex = selected;
  }

  override render() {
    const { label, options, placeholder, value, defaultValue, name, disabled, required, onChanged, onBlur } = this.props;
    const initial = value ?? defaultValue;
    const initialValue = options.some(option => option.value === initial) ? initial : '';
    return (
      <label className="bds-select">
        <span className="bds-select__label">{label}</span>
        <span className="bds-focus-room">
          <select className="bds-select__control bds-control bds-focus"
            ref={this.field} name={name} defaultValue={initialValue} disabled={disabled} required={required}
            onChange={(event) => {
              onChanged?.(event.currentTarget.value);
              if (value !== undefined) this.forceUpdate();
            }} onBlur={onBlur}>
            {placeholder !== undefined ? <option value="">{placeholder}</option>
              : options[0]?.value !== '' && <option value="" hidden disabled />}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>
            ))}
          </select>
        </span>
      </label>
    );
  }
}

export function Select(props: Readonly<SelectProps>) {
  return <NativeSelect {...props} />;
}
