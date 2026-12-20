import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, PanelLeft, RotateCcw, X } from 'lucide-react';
import { SIDEBAR_THEMES, sidebarTheme, type SidebarTheme } from '../../../../constants/sidebarThemes';
import { getSidebarSide } from '../../../../utils/sidebarSide';
import type { SiteData, SiteDataType } from '../../../../types/menu';
import './SidebarThemePicker.css';

const themes: Record<SidebarTheme, [string, string]> = {
    default: ['기본 메뉴', '기존 사이드 메뉴를 그대로 씁니다. PC에서는 아이콘만 남기고 접을 수 있습니다.'],
    overlay: ['오버레이 드로어', '본문을 그대로 두고 그 위로 메뉴를 엽니다. 바깥을 누르면 닫힙니다.'],
    push: ['푸시 드로어', '메뉴가 옆에서 나오며 본문을 밀어냅니다. 닫으면 본문이 다시 넓어집니다.'],
    reveal: ['리빌 메뉴', '본문이 옆으로 이동하면서 뒤에 놓인 메뉴가 드러납니다.'],
    'icon-rail': ['아이콘 레일', '아이콘을 한 줄로 모읍니다. 그룹을 선택하면 옆에 하위 메뉴가 나타납니다.'],
    'expanding-rail': ['확장 레일', '아이콘에 마우스를 올리거나 키보드로 이동하면 메뉴 이름이 펼쳐집니다. 모바일에서는 눌러 펼칩니다.'],
    accordion: ['아코디언 사이드바', '선택한 그룹 바로 아래에 하위 메뉴를 펼치고 다른 그룹은 접습니다.'],
    'two-column': ['2단 사이드바', '첫 번째 칸에서 그룹을 고르면 두 번째 칸에 하위 메뉴가 표시됩니다.'],
    floating: ['플로팅 사이드바', '화면 가장자리에서 살짝 띄운 둥근 패널에 메뉴를 표시합니다.'],
};

// A diagram uses no live menu links or user data. The selected card can replay the transition.
function ThemeDiagram({ theme, right, open }: { theme: SidebarTheme; right: boolean; open: boolean }) {
    const rail = theme === 'icon-rail' || theme === 'expanding-rail';
    const columns = theme === 'two-column';
    const floating = theme === 'floating';
    const narrow = theme === 'icon-rail' || (rail && !open) || (theme === 'default' && !open);
    const width = narrow ? 21 : columns ? 26 : 50;
    const hidden = !open && ['overlay', 'push', 'floating'].includes(theme);
    const shift = theme === 'overlay' ? 0 : theme === 'reveal' || theme === 'push' ? (open ? width : 0)
        : columns ? (open ? 74 : width) : rail ? 21 : floating ? (open ? 58 : 0) : width;
    const panel = <g style={{ transform: `translateX(${hidden ? -60 : floating ? 4 : 0}px)` }}>
        <rect width={width} y={floating ? 4 : 0} height={floating ? 70 : 78} rx={floating ? 7 : 0} fill="#203456" />
        <rect x="5" y="9" width="10" height="8" rx="2" fill="#7dd3fc" />
        {!narrow && !columns && <rect x="19" y="11" width="22" height="4" rx="2" fill="#b1c7e2" />}
        {[0, 1, 2, 3].map(i => <g key={i} style={{ transform: `translateY(${24 + i * 12 + (theme === 'accordion' && open && i > 0 ? 13 : 0)}px)` }}>
            {i === 0 && <rect x="3" y="-2" height="11" width={width - 6} rx="3" fill="#3978ed" />}
            <rect x="7" width="6" height="6" rx="1.6" fill={i ? '#88a0bd' : '#fff'} />
            {!narrow && !columns && <rect x="18" y="1" width={i % 2 ? 19 : 24} height="4" rx="2" fill={i ? '#a5bed8' : '#fff'} />}
        </g>)}
        {theme === 'accordion' && open && [35, 41].map(y => <rect key={y} x="17" y={y} width="21" height="3" rx="1" fill="#96caff" />)}
        {(columns || theme === 'icon-rail') && open && <g>
            <rect x={width} y={columns ? 0 : 21} width="48" height={columns ? 78 : 43} rx={columns ? 0 : 4} fill="#384f71" />
            {[0, 1, 2].map(i => <rect key={i} x={width + 7} y={(columns ? 14 : 29) + i * 11} width={i === 1 ? 33 : 25} height="4" rx="2" fill={i ? '#acbed7' : '#9ccaff'} />)}
        </g>}
    </g>;
    return <svg aria-hidden="true" viewBox="0 0 144 78" className="st-diagram">
        <g transform={right ? 'translate(144 0) scale(-1 1)' : undefined}>
            {theme === 'reveal' && panel}
            <g style={{ transform: `translateX(${shift}px)` }}>
                <rect width="144" height="78" fill="#e3ebf5" />
                <rect width="144" height="15" fill="white" />
                <rect x="7" y="6" width="25" height="3" rx="1.5" fill="#a3b6cc" />
                <rect x="7" y="22" width="74" height="21" rx="4" fill="#a9cdfd" />
                <rect x="7" y="49" width="74" height="22" rx="4" fill="white" />
                {[56, 62].map(y => <rect key={y} x="13" y={y} width="49" height="3" rx="1.5" fill="#c8d7e8" />)}
                {theme === 'overlay' && open && <rect width="144" height="78" fill="#172c4f" opacity=".38" />}
            </g>
            {theme !== 'reveal' && panel}
        </g>
    </svg>;
}

type Props = { siteKey: string; data: SiteDataType; onChange: (site: SiteData) => void };

function ThemeDialog({ siteKey, data, onChange, close }: Props & { close: () => void }) {
    const site = data[siteKey];
    const right = getSidebarSide(siteKey, data) === 'right';
    const current = sidebarTheme(site.sidebarTheme);
    const [selected, select] = useState(current);
    const [open, setOpen] = useState(true);
    const dialog = useRef<HTMLDialogElement>(null);
    const title = useId();
    useLayoutEffect(() => {
        const element = dialog.current!;
        if (element.showModal) element.showModal();
        else element.setAttribute('open', '');
        element.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
        return () => element.close?.();
    }, []);
    function apply() {
        const next = { ...site };
        if (selected === 'default') delete next.sidebarTheme;
        else next.sidebarTheme = selected;
        if (selected !== current) onChange(next);
        close();
    }
    return <dialog className="st-dialog" ref={dialog} aria-labelledby={title}
        onCancel={close} onKeyDown={e => e.stopPropagation()} onClick={event => {
            event.stopPropagation();
            if (event.target === event.currentTarget) close();
        }}>
        <div className="st-body">
            <header>
                <div><h2 id={title}>사이드 메뉴 테마</h2><p><b>{site.name}</b> · {right ? '오른쪽' : '왼쪽'} 메뉴에만 적용됩니다.</p></div>
                <button type="button" aria-label="테마 창 닫기" onClick={close}><X size={20} /></button>
            </header>
            <div className="st-options" role="group" aria-label="테마 선택">
                {SIDEBAR_THEMES.map(theme => <button type="button" key={theme} aria-pressed={theme === selected}
                    aria-label={themes[theme][0]} onClick={() => { select(theme); setOpen(true); }}>
                    <ThemeDiagram theme={theme} right={right} open={theme !== selected || open} />
                    <span>{themes[theme][0]}{theme === current && <small>현재</small>}</span>
                    {theme === selected && <i><Check size={14} strokeWidth={3} /></i>}
                </button>)}
            </div>
            <div className="st-help">
                <p aria-live="polite">{themes[selected][1]}</p>
                <button type="button" onClick={() => setOpen(!open)}>{open ? '접기 미리보기' : '펼치기 미리보기'}</button>
            </div>
            <footer>
                <button type="button" onClick={() => { select('default'); setOpen(true); }}><RotateCcw size={15} /> 기본값 복원</button>
                <button type="button" onClick={close}>취소</button>
                <button type="button" className="st-apply" disabled={current === selected} onClick={apply}>테마 적용</button>
            </footer>
        </div>
    </dialog>;
}

export default function SidebarThemePicker(props: Props) {
    const [editing, setEditing] = useState(false);
    const label = themes[sidebarTheme(props.data[props.siteKey].sidebarTheme)][0];
    return <>
        <button type="button" className="st-trigger" aria-haspopup="dialog" aria-label={`사이드 메뉴 테마 · ${label}`} onClick={() => setEditing(true)}>
            <PanelLeft size={16} /><span>메뉴 테마</span><strong>{label}</strong>
        </button>
        {editing && createPortal(<ThemeDialog {...props} close={() => setEditing(false)} />, document.body)}
    </>;
}
