import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './ExpenseTeamSelect.css';

type Team = { id: string; name: string };
const searchKey = (value: string) => value.replace(/\s+/g, '').toLocaleLowerCase('ko-KR');
const MENU_MAX_HEIGHT = 240;
const MENU_GAP = 4;
const VIEWPORT_GUTTER = 8;

export default function ExpenseTeamSelect({ teams, value, onChange, mobile = false }: {
  teams: Team[];
  value: string;
  onChange: (id: string) => void;
  mobile?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<React.CSSProperties>();
  const selected = teams.find(team => team.id === value);
  const matches = teams.filter(team => searchKey(team.name).includes(searchKey(query)));
  const activeIndex = Math.min(active, matches.length - 1);

  useLayoutEffect(() => {
    if (!mobile || !open) return;
    const viewport = window.visualViewport;
    const updatePosition = () => {
      if (!input.current || !list.current) return;
      const rect = input.current.getBoundingClientRect();
      const viewportTop = (viewport?.offsetTop ?? 0) + VIEWPORT_GUTTER;
      const viewportBottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) - VIEWPORT_GUTTER;
      const belowStart = Math.max(viewportTop, rect.bottom + MENU_GAP);
      const aboveEnd = Math.min(viewportBottom, rect.top - MENU_GAP);
      const below = Math.max(0, viewportBottom - belowStart);
      const above = Math.max(0, aboveEnd - viewportTop);
      const desiredHeight = Math.min(MENU_MAX_HEIGHT, list.current.scrollHeight + 2);
      const placeAbove = below < desiredHeight && above > below;
      const height = Math.min(desiredHeight, placeAbove ? above : below);
      setPosition({ left: rect.left, width: rect.width, top: placeAbove ? aboveEnd - height : belowStart, maxHeight: height });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    viewport?.addEventListener('resize', updatePosition);
    viewport?.addEventListener('scroll', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      viewport?.removeEventListener('resize', updatePosition);
      viewport?.removeEventListener('scroll', updatePosition);
    };
  }, [mobile, open, matches.length, query]);

  const choose = (team: Team) => {
    if (input.current?.matches(':disabled')) return;
    onChange(team.id); setOpen(false); setQuery('');
    if (mobile) input.current?.blur();
  };
  const options = open && <ul ref={list} id={`${id}-list`} role="listbox" aria-label="청구팀 검색 결과"
    className={`expense-team-options${mobile ? ' expense-team-options--mobile' : ''}`}
    style={mobile ? position ?? { visibility: 'hidden' } : undefined}>
    {matches.map((team, index) => <li id={`${id}-option-${index}`} key={team.id} role="option"
      aria-selected={team.id === value} className={index === activeIndex ? 'active' : undefined}
      onMouseDown={event => event.preventDefault()} onClick={() => choose(team)}>{team.name}</li>)}
    {!matches.length && <li role="presentation"><span role="status">검색 결과가 없습니다.</span></li>}
  </ul>;

  return <div className="expense-team-select">
    <label htmlFor={id}>청구팀</label>
    <input id={id} ref={input} role="combobox" autoComplete="off" required
      aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`}
      aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
      placeholder="팀 이름을 검색해서 선택" value={open ? query : selected?.name || ''}
      onFocus={event => {
        if (mobile) event.currentTarget.scrollIntoView?.({ block: 'center' });
        setOpen(true); setQuery(''); setActive(0);
      }}
      onClick={() => { if (!open) { setOpen(true); setQuery(''); setActive(0); } }}
      onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); }}
      onBlur={() => { setOpen(false); setQuery(''); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false); setQuery(''); }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (!open) { setOpen(true); setQuery(''); setActive(0); }
          else setActive(index => Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
        }
        if (event.key === 'Enter' && open) { event.preventDefault(); if (matches[activeIndex]) choose(matches[activeIndex]); }
      }} />
    {mobile ? createPortal(options, document.body) : options}
  </div>;
}
