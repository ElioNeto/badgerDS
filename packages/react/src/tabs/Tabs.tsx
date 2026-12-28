import { useId, useRef, useState, type KeyboardEvent } from 'react';
import './tabs.css';

export interface TabItem { value: string; label: string; content: string }
export interface TabsProps {
  label: string;
  tabs: readonly TabItem[];
  value?: string;
  defaultValue?: string;
  activation?: 'automatic' | 'manual';
  onChanged?: (value: string) => void;
}

export function Tabs({ label, tabs, value, defaultValue, activation = 'automatic', onChanged }: Readonly<TabsProps>) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [local, setLocal] = useState(defaultValue ?? tabs[0]?.value ?? '');
  const selected = value ?? local;
  const current = tabs.some(tab => tab.value === selected) ? selected : tabs[0]?.value;
  const [focused, setFocused] = useState<string | null>(null);
  function choose(next: string) {
    if (next === current) return;
    if (value === undefined) setLocal(next);
    onChanged?.(next);
  }
  function keyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setFocused(tabs[next].value);
    list.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
    if (activation === 'automatic') choose(tabs[next].value);
  }
  return <div className="bds-tabs">
    <div ref={list} role="tablist" aria-label={label} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
    }}>
      {tabs.map((tab, index) => <span className="bds-focus-room" key={tab.value}>
        <button type="button" role="tab" className="bds-tabs__tab bds-focus" id={`${id}-tab-${index}`}
          aria-controls={`${id}-panel-${index}`} aria-selected={tab.value === current}
          tabIndex={(focused ?? current) === tab.value ? 0 : -1}
          onFocus={() => setFocused(tab.value)} onKeyDown={event => keyDown(event, index)} onClick={() => choose(tab.value)}>{tab.label}</button>
      </span>)}
    </div>
    {tabs.map((tab, index) => <div role="tabpanel" key={tab.value} id={`${id}-panel-${index}`}
      aria-labelledby={`${id}-tab-${index}`} hidden={tab.value !== current} tabIndex={0}>{tab.content}</div>)}
  </div>;
}
