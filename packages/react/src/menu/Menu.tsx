import { useId, useRef, useState, type KeyboardEvent } from 'react';
import './menu.css';

export interface MenuItem { value: string; label: string; disabled?: boolean }
export interface MenuProps { label: string; items: readonly MenuItem[]; onSelect?: (value: string) => void }

export function Menu({ label, items, onSelect }: Readonly<MenuProps>) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const search = useRef({ text: '', time: 0 });
  function focus(index: number) {
    setActive(index);
    requestAnimationFrame(() => root.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]')[index]?.focus());
  }
  function show(index: number) { setOpen(true); focus(index); }
  function close(restore: boolean) { setOpen(false); if (restore) trigger.current?.focus(); }
  function choose(item: MenuItem) { if (!item.disabled) { onSelect?.(item.value); close(true); } }
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
    if (event.key === 'Tab') { close(false); return; }
    if (!items.length) return;
    let index: number;
    switch (event.key) {
      case 'ArrowDown': index = (active + 1) % items.length; break;
      case 'ArrowUp': index = (active + items.length - 1) % items.length; break;
      case 'Home': index = 0; break;
      case 'End': index = items.length - 1; break;
      default: {
        if (event.key.length !== 1 || event.ctrlKey || event.altKey || event.metaKey) return;
        const now = Date.now();
        const char = event.key.toLocaleLowerCase();
        const previous = now - search.current.time < 500 ? search.current.text : '';
        const query = previous === char ? char : previous + char;
        search.current = { text: query, time: now };
        index = items.findIndex((_, offset) => items[(active + 1 + offset) % items.length].label.toLocaleLowerCase().startsWith(query));
        if (index < 0) return;
        index = (active + 1 + index) % items.length;
      }
    }
    event.preventDefault();
    focus(index);
  }
  return <div className="bds-menu" ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close(false);
  }}>
    <span className="bds-focus-room"><button ref={trigger} type="button" className="bds-menu__trigger bds-focus"
      aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => open ? close(false) : show(0)} onKeyDown={event => {
        if (items.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          event.preventDefault(); show(event.key === 'ArrowDown' ? 0 : items.length - 1);
        }
      }}>{label}</button></span>
    {open && <div id={id} role="menu" tabIndex={-1} aria-label={label} className="bds-menu__items" onKeyDown={keyDown}>
      {items.map((item, index) => <button type="button" role="menuitem" key={item.value}
        className="bds-menu__item bds-focus" tabIndex={index === active ? 0 : -1}
        aria-disabled={item.disabled || undefined} onFocus={() => setActive(index)} onClick={() => choose(item)}>{item.label}</button>)}
    </div>}
  </div>;
}
