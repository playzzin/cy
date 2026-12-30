import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, Download, Expand, LayoutGrid, Ruler, X } from 'lucide-react';
import { useSiteMode } from '../../../contexts/SiteModeContext';
import './MaterialCatalog.css';
import { accessFor, chapterOf, chapters, contents, diameters, figure, hatchFigure, lastPage, lengths, pdfUrl, references, searchCatalog, sheets, widths, type Sheet, type Spec } from './catalog';
import { catalogLink as href, isSelected, readChoice, rowChoice, type Choice, type SelectChoice } from './catalogSelection';
import { useContent } from '../showcase/content';
import CatalogShare from './CatalogShare';
import CatalogCover from './CatalogCover';
import { LedgerMeasure } from './LedgerMeasure';
import { MaterialViewer } from './MaterialViewer';
import { accessOptions } from './materialStudio';
import { SiteTour } from './SiteTour';
import { SpecSummary } from './SpecSummary';
import PartDimensions from './PartDimensions';
import { getPartSpec, type PartChoice } from './partSpecs';

const two = (n: number) => String(n).padStart(2, '0');
const source = (page: number) => pdfUrl + '#page=' + page;

function Index({ query, onQuery }: { query: string; onQuery: (value: string) => void }) {
    const matches = query.trim() ? searchCatalog(query) : [];
    return <>
        <CatalogCover query={query} onQuery={onQuery} />
        {query.trim() ? <div className="mc-results">
            <p role="status">{matches.length ? matches.length + '개 페이지' : '검색 결과가 없습니다. 다른 품목명이나 규격을 입력해 주세요.'}</p>
            {matches.map(({ page, title, selection, match }) => <Link to={href(page,selection)} key={page}>
                <span>{two(page)}쪽 · {chapterOf(page).name}</span><b>{title}{match && <small>{match}</small>}</b><ArrowRight />
            </Link>)}
        </div> : <><h2 className="mc-index-title">품목별 찾아보기</h2><nav aria-label="품목별 목차" className="mc-index">
            {chapters.map(({ name, start, image }, i) => <section key={start}>
                <Link to={href(start)} className="mc-category">
                    <span>{i ? two(i) : '비교'}</span><h3>{name}</h3><ArrowUpRight />
                    <img src={figure(image)} loading="lazy" alt="" />
                </Link>
                {contents(start).map(({ page, title }) => <Link className="mc-entry" to={href(page)} key={page}>
                    {title}<span>{two(page)}쪽</span>
                </Link>)}
            </section>)}
        </nav></>}
        <p className="mc-note">제품 이미지는 규격을 바탕으로 만든 3D 예시입니다. 실제 납품 제품은 결합부 모양과 중량이 다를 수 있습니다.</p>
    </>;
}

function Comparisons({ page }: { page: number }) {
    if (page === 3) return <div className="mc-comparison">
        <div className="mc-ticks">{[0, 1, 2, 3, 4, 5, 6].map(i => <span key={i}>{i * 1000}</span>)}</div>
        {lengths.map(([name, label, length, to], i) => <Link to={href(to, to === 12
            ? {width:'500', length:String(length)} : searchCatalog(label).find(hit=>hit.page===to)?.selection)} key={name}>
            <span>{name}<small>{label}</small></span>
            <div><img alt="" style={{ width: length / 60 + '%', animationDelay: i * 55 + 'ms' }} src={figure('3-' + (i + 1))} /></div>
            <b>{length.toLocaleString('ko-KR')} <ArrowUpRight /></b>
        </Link>)}
    </div>;
    if (page === 4) return <div className="mc-circles">
        {diameters.map(([name, size, to], i) => <Link key={name} to={href(to)}>
            <div><img src={figure('4-' + (i + 1))} alt="" style={{ width: Number(size) / 60.5 * 100 + '%', animationDelay: i * 85 + 'ms' }} /></div>
            {name}<strong>Ø{size} mm</strong>
        </Link>)}
    </div>;
    return null;
}

type SelectionProps = { choice: Choice; select: SelectChoice };

function Assembly({ assembly, choice, select, system }: { assembly: NonNullable<Sheet['assembly']>; system:5|9 } & SelectionProps) {
    const active = Number(choice.part || '1') - 1;
    const access=choice.access==='hatch' || choice.access==='stairs' ? choice.access : system===9 ? accessFor(active) : 'deck';
    const setActive = (i: number) => select({part:String(i+1),...(i<6 && access!=='deck' && !(access==='stairs' && i===3) ? {access} : {})});
    const [part, description, page] = assembly.parts[active];
    const [dimensionsOpen, setDimensionsOpen] = useState(false);
    const [focusRequest,refocus]=React.useReducer((value:number)=>value+1,0);
    const [assemblyRequest,showAssembly]=React.useReducer((value:number)=>value+1,0);
    const changeAccess=(i:number)=>{showAssembly();refocus();select({part:String(i+1)});};
    const [detailRequest,inspect]=React.useReducer((value:number)=>value+1,0);
    const [lines,setLines]=useState(false);
    const [choices,setChoices]=useState<Record<number,PartChoice>>({});
    const snapshotRef=React.useRef<() => Promise<Blob | undefined>>();
    const spec=React.useMemo(()=>getPartSpec(assembly.parts[active],choices[active]),[assembly,active,choices]);
    const dimensionsId = React.useId();
    const station = useRef<HTMLDivElement>(null);
    const caption = <><span><strong>{active+1} · {part}</strong>{description}</span>
        <Link to={page===13 || page===25 ? spec?.href ?? href(page) : href(page)}>{part} 규격 <ArrowRight /></Link></>;
    const accessPositions=access==='stairs' ? [[14,58],[56,86],[45,53],[0,0],[18,20],[85,85]] :
        [[16,51],[64,78],[82,43],[33,38],[29,21],[42,90]];
    const diagram = <figure><div>
            <img src={figure(access==='deck' ? assembly.image : '9-'+access)} alt="조립된 부재 위치" />
            {assembly.parts.map(([name,,, x, y], i) => (system===5 || (i<6 && !(access==='stairs' && i===3)) || accessFor(i)===access) &&
                <button type="button" key={name} aria-label={name + ' 위치'}
                aria-pressed={active === i} style={access!=='deck' && i<6 ?
                    {left:accessPositions[i][0]+'%',top:accessPositions[i][1]+'%'} : {left:x+'%',top:y+'%'}}
                onClick={() => setActive(i)}>{i+1}</button>)}
        </div>
            <figcaption aria-live="polite">{caption}</figcaption>
        </figure>;
    return <div className="mc-assembly">
        <div className="mc-station" data-access={access} ref={station}>
            {system===9 && <div role="group" className="mc-access" aria-label="작업발판과 승강 방식">
                {accessOptions.map(([text,i])=>
                    <button type="button" key={i} aria-pressed={access===accessFor(i)}
                        onClick={()=>changeAccess(i)}>{text}</button>)}
            </div>}
            <MaterialViewer snapshotRef={snapshotRef} page={system} active={choice.part ? active : -1} partName={part} access={access}
                spec={spec} lines={lines} onLines={next=>{
                    setLines(next);
                    if (next) setDimensionsOpen(true);
                }}
                focusRequest={focusRequest} detailRequest={detailRequest} assemblyRequest={assemblyRequest}
                onAccess={system===9 ? changeAccess : undefined} onPick={setActive} fallback={diagram} />
            <SiteTour page={system} access={access}/>
            <div className="mc-active-part" aria-live="polite">{caption}</div>
            {access==='hatch' && <small className="mc-hatch-note">구조 예시입니다. {hatchFigure.notice}</small>}
        </div>
        <div className="mc-toolbox">
            <button type="button" className="mc-dimension-toggle" aria-expanded={dimensionsOpen}
                aria-controls={dimensionsId} onClick={() => setDimensionsOpen(open => !open)}>
                <Ruler aria-hidden="true" />치수 보기<ChevronDown aria-hidden="true" />
            </button>
            <div id={dimensionsId} hidden={!dimensionsOpen}>
                {dimensionsOpen && spec && <PartDimensions spec={spec} onChange={value=>{
                    setChoices(current=>({...current,[active]:value}));
                    inspect();
                    setLines(true);
                }} />}
                {dimensionsOpen && !spec && <Link to={href(page)}>{part} 규격 보기</Link>}
            </div>
            {spec && <SpecSummary snapshotRef={snapshotRef} key={system} spec={spec} label={system===5?'시스템동바리':'시스템비계'}/>}
        </div>
        <div className="mc-parts">{assembly.parts.map(([name, role, to], i) => <div key={name} data-selected={active === i}>
            <button type="button" aria-pressed={active === i} onClick={() => {
                refocus();
                setActive(i);
                if (station.current && station.current.getBoundingClientRect().top < 65) {
                    station.current.scrollIntoView?.({block:'start'});
                }
            }}><b>{i+1}</b>
                <span>{name}<small>{role}</small></span></button>
            <Link to={href(to)} aria-label={name + ' 상세 규격'}>{two(to)}쪽<ArrowUpRight /></Link>
        </div>)}</div>
    </div>;
}

type Zoom = (key: string, label: string) => void;
type BlockProps = SelectionProps & { block: Spec; index: number; zoom: Zoom };
function Diagram({ block, index, zoom, choice, select }: BlockProps) {
    const { pictures, rows, layout } = block;
    const selected = Math.max(0,widths.indexOf(Number(choice.width)));
    const pick = (row: number, key: string, label: string) => {
        select(rowChoice(block,index,row));
        zoom(key,label);
    };
    if (!pictures.length) return null;
    if (layout === 'platform') return <>
        <div className="mc-widths" role="group" aria-label="발판 폭">
            {widths.map((width, i) => <button type="button" key={width} aria-pressed={selected === i} onClick={() => select({width:String(width)})}>
                폭 {width} mm</button>)}
        </div>
        {choice.length && <div className="mc-chosen" role="status">선택 규격　{widths[selected]} × {Number(choice.length).toLocaleString('ko-KR')} mm</div>}
        <div className="mc-platforms">
            {rows.map(([length, both], i) => {
                const value = Number(length.replace(',', ''));
                const label = widths[selected] + ' × ' + length;
                return <button type="button" key={length} data-picked={isSelected(choice,block,index,i)}
                    aria-label={label + ' 확대'} onClick={() => pick(i,pictures[i*3 + selected], label)}>
                    <span><img src={figure(pictures[i*3 + selected])} alt="" style={{ width: value/1817*100 + '%' }} /></span>
                    <b>{length}<small>{both}</small></b>
                </button>;
            })}
        </div>
    </>;
    if (layout === 'length' || layout === 'upright' || layout === 'ledger') {
        const values = rows.map(row => {
            const column = block.headers.findIndex(title => /^(길이 L|길이|최고 높이|최대 길이|수평재 길이|조절 범위|수직재 중심 간격|폭 × 길이)/.test(title));
            return Number(row[column].replace(/[, m]/g, '').split(/[×~]/).pop());
        });
        const largest = Math.max(...values);
        return <div className="mc-ruler" data-ledger={layout === 'ledger'}>
            {pictures.map((key,i) => {
                const size = block.headers[1] === '폭 × 길이' ? rows[i][1] : values[i].toLocaleString('ko-KR');
                const label = rows[i][0] + ' · ' + size + (block.headers[0] === '길이 (m)' ? ' m' : ' mm');
                return <button type="button" key={key} data-picked={isSelected(choice,block,index,i)} onClick={() => pick(i,key,label)} aria-label={label + ' 확대'}>
                    <span>{rows[i][0]}</span>
                    <div><i style={{ width: values[i]/largest*100+'%', animationDelay: i*70+'ms' }}>
                        <img src={figure(key)} alt="" /></i></div>
                    <b>{values[i].toLocaleString('ko-KR')}</b>
                </button>;
            })}
        </div>;
    }
    return <div className="mc-pictures">
        {pictures.map((key,i) => <button key={key} type="button" data-picked={isSelected(choice,block,index,i)} onClick={() => pick(i,key, rows[i][0])}>
            <img src={figure(key)} loading="lazy" alt="" /><span>{rows[i][0]} <Expand /></span></button>)}
    </div>;
}

function Block(props: BlockProps) {
    const {block, zoom, index, choice} = props;
    return <section className="mc-block">
        <h2>{block.name}</h2>
        {block.pictures.includes(hatchFigure.plan) && <div className="mc-hatch-note">
            <strong>개폐형 발판은 구조 예시입니다.</strong> {hatchFigure.notice}{' '}
            <a href={hatchFigure.source} target="_blank" rel="noreferrer">명진공업 제품 사진·규격 <ArrowUpRight aria-hidden="true" /></a>
        </div>}
        <Diagram {...props} />
        {block.headers.length > 1 && <table aria-label={block.name + ' 규격'}>
            <thead><tr>{block.headers.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{block.rows.map((row, i) => <tr key={i} data-picked={isSelected(choice,block,index,i)}>
                <th scope="row">{block.headers.includes('간격 차이') ?
                    <button type="button" onClick={e=>{
                        props.select({model:row[0]});
                        e.currentTarget.closest('article')?.querySelector<HTMLSelectElement>('.mc-measure select')?.focus();
                    }}>{row[0]}</button> : row[0]}</th>
                {row.slice(1).map((value, j) => <td key={j} data-label={block.headers[j+1]}>{value}</td>)}
            </tr>)}</tbody>
        </table>}
        {block.note && <p>{block.note}</p>}
        {block.detail && <button type="button" className="mc-detail" data-hatch={block.detail===hatchFigure.open} onClick={() => zoom(block.detail!, block.name)}>
            <img src={figure(block.detail)} alt="" loading="lazy" /><span>{block.caption}</span><Expand />
        </button>}
    </section>;
}

function References() {
    return <section className="mc-block">
        <h2>치수 읽는 법</h2>
        <dl>
            <dt>L · 길이</dt><dd>수직재는 상부 삽입관을 뺀 본체 길이입니다. 조절형 부재는 최대 길이로 그렸습니다.</dd>
            <dt>수평재</dt><dd>6쪽과 10쪽은 수직재 중심 간격, 15쪽은 부재 자체 길이와 중심 간격을 함께 표시합니다.</dd>
            <dt>Ø · 외경</dt><dd>PDF 4쪽의 1:1 단면은 표시한 외경만 실제 크기입니다. 인쇄 후 50 mm 검증선을 확인하세요.</dd>
            <dt>중량</dt><dd>표에 표시된 부재 한 개의 중량입니다. 공개 규격표에 없는 중량은 추정하지 않았습니다.</dd>
        </dl>
        <h2>공개 규격표</h2>
        {references.map(([name, title, note, link]) => <a key={link} href={link} className="mc-source" target="_blank" rel="noreferrer">
            <span>{name}</span><strong>{title}</strong><span>{note}</span><ArrowUpRight /></a>)}
    </section>;
}

function Details({ sheet }: { sheet: Sheet }) {
    const { page, title, intro, assembly, blocks, caution } = sheet;
    const chapter = chapterOf(page);
    const [params, setParams] = useSearchParams();
    const choice = readChoice(sheet,params);
    const select = (values: Choice) => {
        const next = new URLSearchParams(params);
        if ('part' in values) next.delete('access');
        if ('model' in values) next.delete('item');
        if ('item' in values) next.delete('model');
        Object.entries(values).forEach(([key,value])=>next.set(key,value));
        setParams(next, {replace:true, preventScrollReset:true});
    };
    const share = href(page,choice);
    const [zoomed, setZoomed] = useState<{ key: string; label: string }>();
    const dialog = useRef<HTMLDialogElement>(null);
    const zoom: Zoom = (key, label) => {
        setZoomed(key===hatchFigure.plan || key===hatchFigure.open
            ? { key:hatchFigure.open, label:label+' · '+hatchFigure.label }
            : { key, label });
        dialog.current?.showModal();
    };
    return <>
        <header className="mc-sheet-heading">
            <span className="mc-eyebrow">{chapter.name} &nbsp; / &nbsp; {two(page)}쪽</span>
            <h1>{title}</h1>
            <p>{intro}</p>
            <div><span className="mc-unit"><Ruler />{page === 18 ? '외경 mm · 길이 m' : '치수 mm · 중량 kg'}</span>
                <a href={source(page)} target="_blank" rel="noreferrer">원본 {page}쪽 보기 <ArrowUpRight /></a>
                <CatalogShare search={share} key={share} /></div>
        </header>
        <Comparisons page={page} />
        {assembly && <Assembly assembly={assembly} choice={choice} select={select} system={page===5 ? 5 : 9} />}
        {page === 15 && <LedgerMeasure choice={choice} select={select} />}
        {blocks.map((block,index) => {
            const spec = <Block key={block.name} block={block} index={index} zoom={zoom} choice={choice} select={select} />;
            return block.layout === 'ledger' ? <details key={block.name} className="mc-original">
                <summary>원본 H-18 결합 전후 그림 및 규격</summary>{spec}
            </details> : spec;
        })}
        {page === 24 && <References />}
        {[5,8,9,13,24,25,26].includes(page) && <nav className="mc-guide" aria-label="연결 자료">
            {[5,8,24].includes(page) && <Link to={href(25)}>25쪽 · 멍에재 길이와 상부 지지</Link>}
            {[9,13,24].includes(page) && <Link to={href(26)}>26쪽 · 해치와 워킹타워 비교</Link>}
            {page===25 && <Link to={href(5,{part:'7'})}>멍에재 3D 보기</Link>}
            {page===26 && <Link to={href(13)}>13쪽 · 승강 자재 규격표</Link>}
            {(page===13 || page===26) && ['해치발판','수직사다리','워킹타워'].map((name,n)=>
                <Link key={name} to={href(9,{part:String(7+n)})}>{name} 3D 보기</Link>)}
            {page>=25 && <Link to={href(24)}>확인한 자료와 규격 기준</Link>}
        </nav>}
        {caution && <p className="mc-note">{caution}</p>}
        {[5,6,10].includes(page) && <Link className="mc-related" to={href(15,choice.model?.startsWith('H-') ? {model:choice.model} : {})}>수평재 길이와 기둥 간격 비교 <ArrowRight /></Link>}
        <footer>
            <Link to={href(page-1)}><ArrowLeft />{page === 3 ? '목차' : '이전'}</Link>
            {page > 3 && <Link to="?"><LayoutGrid /> 목차</Link>}
            <Link to={href(page === lastPage ? 3 : page+1)}>{page === lastPage ? '처음' : '다음'}<ArrowRight /></Link>
        </footer>
        <dialog ref={dialog} aria-label="자재 확대 보기" data-hatch={zoomed?.key===hatchFigure.open} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
            {zoomed && <div><strong>{zoomed.label}</strong><img src={figure(zoomed.key)} alt={zoomed.label} />
                {zoomed.key===hatchFigure.open && <p className="mc-hatch-note">{hatchFigure.notice}</p>}
            </div>}
            <button type="button" aria-label="확대 보기 닫기" onClick={() => dialog.current?.close()}><X /></button>
        </dialog>
    </>;
}

export default function MaterialCatalog() {
    const {data}=useContent();
    const { isDarkMode } = useSiteMode();
    const [params, setParams] = useSearchParams();
    const [query, setQuery] = useState('');
    const sheet = sheets.find(s => s.page === Number(params.get('page')));
    const root = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const picked = sheet?.page === 15 ? undefined : root.current?.querySelector<HTMLElement>('button[data-picked=true]');
        if (picked && picked.getBoundingClientRect().bottom > window.innerHeight - 32) {
            picked.scrollIntoView?.({block:'center',behavior:'instant'});
        } else root.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
        root.current?.focus({ preventScroll: true });
    }, [sheet]);
    return <div className="cy-materials" data-dark={isDarkMode} ref={root} tabIndex={-1}>
        <div className="mc-shell">
            {sheet ? <>
                <div className="mc-tools">
                    <Link to="?"><LayoutGrid /> 자재소개</Link>
                    <label><select value={sheet.page} aria-label="카탈로그 페이지" onChange={event => setParams({page:event.target.value})}>
                        {chapters.map(chapter => <optgroup key={chapter.start} label={chapter.name}>
                            {contents(chapter.start).map(s => <option key={s.page} value={s.page}>{two(s.page)} · {s.title}</option>)}
                        </optgroup>)}
                    </select><ChevronDown /></label>
                </div>
                <div className="mc-reading">
                    <nav aria-label="카탈로그 목차">
                        {chapters.map(chapter => <div key={chapter.start}>
                            <Link to={href(chapter.start)} data-current={chapter === chapterOf(sheet.page)}>{chapter.name}<ArrowDownRight /></Link>
                            {chapter === chapterOf(sheet.page) && contents(chapter.start).map(s => (
                                <Link key={s.page} to={href(s.page)} aria-current={s.page === sheet.page ? 'page' : undefined}>
                                    {s.page === sheet.page && <Check />}{s.title}
                                </Link>))}
                        </div>)}
                        <a href={pdfUrl} download="청연ENG_가설자재_카탈로그.pdf"><Download /> PDF 내려받기</a>
                    </nav>
                    <article key={sheet.page}><Details sheet={sheet} />
                        {data.specs.filter(item=>item.page===sheet.page).map((item,i)=><aside key={i} className="cy-stage">
                            <span className="cy-stage-kicker">추가 규격 · {sheet.page}쪽</span><h3>{item.name}</h3>
                            <p>{item.value}</p><small>근거 자료 · {item.source}</small>
                        </aside>)}
                    </article>
                </div>
            </> : <Index query={query} onQuery={setQuery} />}
        </div>
    </div>;
}
