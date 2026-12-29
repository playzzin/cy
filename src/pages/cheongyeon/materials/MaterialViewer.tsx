import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Box, ChevronDown, Eye, EyeOff, Image, Maximize, Minimize, Pause, Play, RotateCcw, Ruler, Scan, ZoomIn, ZoomOut } from 'lucide-react';
import type { PartSpec } from './partSpecs';
import type { SystemPage } from './materialRig';
import { accessFor, type Access } from './catalog';
import type { createMaterialScene, ViewMode } from './materialScene';
import { accessOptions, presentation, describeSpec } from './materialStudio';
import { StudioTools, saveBlob } from './StudioTools';
import { useViewerFullscreen } from './useViewerFullscreen';
import './MaterialViewer.css';
import './ViewerFullscreen.css';

type Renderer = ReturnType<typeof createMaterialScene>;
type Props = {
    page:SystemPage;
    snapshotRef?:React.MutableRefObject<(() => Promise<Blob | undefined>) | undefined>;
    access?:Access;
    active?:number;
    partName?:string;
    onPick:(part:number)=>void;
    onAccess?:(part:number)=>void;
    cover?:boolean;
    spec?:PartSpec;
    lines?:boolean;
    focusRequest?:number;
    assemblyRequest?:number;
    detailRequest?:number;
    onLines?:(show:boolean)=>void;
    fallback:React.ReactNode;
};

function prefersIllustration() {
    const device = navigator as Navigator & {deviceMemory?:number;connection?:{saveData?:boolean}};
    return device.connection?.saveData || (device.deviceMemory ?? 8)<4 ||
        (device.hardwareConcurrency || 8)<4 || !window.WebGL2RenderingContext || !window.IntersectionObserver;
}

export function MaterialViewer({page,snapshotRef,active=-1,partName,onPick,onAccess,cover=false,fallback,spec,lines,onLines,focusRequest=0,assemblyRequest=0,detailRequest=0,access='deck'}:Props) {
    const viewer=useRef<HTMLDivElement>(null);
    const canvas=useRef<HTMLCanvasElement>(null);
    const overlay=useRef<SVGSVGElement>(null);
    const renderer=useRef<Renderer>();
    const pick=useRef(onPick);
    pick.current=onPick;
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const [rotating,setRotating]=useState(cover && !reduced);
    const [view,setView]=useState<ViewMode>('assembled');
    const level=typeof view==='number' ? view : view==='expanded' ? 100 : 0;
    const sliderId=React.useId();
    const [solo,setSolo]=useState(false);
    const [hatchOpen,setHatchOpen]=useState(true);
    const [stage,setStage]=useState(-1);
    const [play,setPlay]=useState(false);
    const [xray,setXray]=useState(false);
    const [hidden,hide]=useState<number[]>([]);
    const steps=React.useMemo(()=>presentation(page,access),[page,access]);
    const accessChoice=accessOptions.find(([,i])=>accessFor(i)===access);
    const touring=stage>=0 && !!steps[stage];
    const showLines=lines && view!=='joint' && !touring && !hidden.includes(active);
    const advance=React.useCallback((step:number)=>{
        setRotating(false);
        setStage(step);
        if(step>=0) {
            setView('assembled');
            setSolo(false);
            setXray(false);
            hide([]);
        }
    },[]);
    useEffect(()=>{
        if (cover) return;
        setStage(-1);
        setPlay(false);
        setRotating(false);
        hide(prev=>prev.includes(active) ? prev.filter(id=>id!==active) : prev);
    },[focusRequest,active,cover]);
    useEffect(()=>{
        hide([]);
        setXray(false);
    },[access]);
    useEffect(()=>{
        if (!detailRequest) return;
        setStage(-1);
        setPlay(false);
        setRotating(false);
        setView('assembled');
        setSolo(true);
        hide([]);
    },[detailRequest]);
    const [flat,setFlat]=useState(prefersIllustration);
    const [status,setStatus]=useState<'loading'|'ready'|'failed'>('loading');
    const ready=status==='ready' && !flat;
    const {full,clean,button,toggle,toggleTools}=useViewerFullscreen(viewer,ready && !cover);
    useEffect(()=>{
        const hatchLink=access==='hatch' && window.innerWidth<=900;
        if (cover || (!hatchLink && (!ready || (active<0 && !detailRequest)))) return;
        // A query change can move the page before the lazy viewer is ready.
        // Align only if the selected part would sit behind the header or below the fold.
        const frame=requestAnimationFrame(()=>{
            const panel=viewer.current;
            const station=panel?.closest<HTMLElement>('.mc-station');
            if (!panel || !station || panel.dataset.full==='true') return;
            const rect=panel.getBoundingClientRect();
            const inset=parseFloat(getComputedStyle(panel).scrollMarginTop)||0;
            if(rect.top>=inset-1 && rect.bottom<=window.innerHeight+1) return;
            const fits=rect.bottom-station.getBoundingClientRect().top+inset<=window.innerHeight;
            const target=!ready || fits ? station : panel;
            target.scrollIntoView?.({block:'start',behavior:'instant'});
            const focus=document.activeElement;
            if (focus && station.contains(focus) && !panel.contains(focus) &&
                focus.getBoundingClientRect().top<inset) panel.focus({preventScroll:true});
        });
        return ()=>cancelAnimationFrame(frame);
    },[ready,access,active,cover,focusRequest,assemblyRequest,detailRequest,lines,hatchOpen]);
    useEffect(()=>{
        if (assemblyRequest) {
            setSolo(false);
            setRotating(false);
            setView('assembled');
            setHatchOpen(true);
            setStage(-1);
            setPlay(false);
            hide([]);
        }
    },[assemblyRequest]);
    useEffect(()=>{
        const element=canvas.current;
        if (!element || flat) return;
        let cancelled=false;
        const failure=()=>{
            if (!cancelled) {
                setStatus('failed');
                setFlat(true);
                setRotating(false);
            }
        };
        const load=async()=>{
            try {
                const {createMaterialScene: mount}=await import('./materialScene');
                if(cancelled) return;
                renderer.current=mount(element,{page,intro:cover,pick:i=>{
                    setStage(-1);
                    setPlay(false);
                    pick.current(i);
                },stop:()=>{setRotating(false);setPlay(false);},
                    toggleLid:()=>setHatchOpen(open=>!open),failure});
                setStatus('ready');
            } catch { failure(); }
        };
        // Do not request Three.js until this viewer is near the viewport.
        if (!window.IntersectionObserver) {failure();return;}
        const observer=new IntersectionObserver(entries=>{
            if(entries.some(entry=>entry.isIntersecting)) {
                observer.disconnect();
                void load();
            }
        },{rootMargin:'160px'});
        observer.observe(element);
        return ()=>{
            cancelled=true;
            observer.disconnect();
            renderer.current?.dispose();
            renderer.current=undefined;
        };
    },[page,cover,flat]);
    useEffect(()=>{
        if (ready) renderer.current?.setView({
            mode:view,fullscreen:full,spinning:rotating,part:touring || hidden.includes(active) ? -1 :
                solo || showLines || view==='joint' ? Math.max(active,0) : active,solo,focusRequest,
            overlay:showLines ? overlay.current : null, spec,access,hatchOpen,xray,
            hidden:touring ? steps.slice(stage+1).map(i=>i.part) : hidden,stage:steps[stage]?.part,
        });
    },[ready,full,view,rotating,active,solo,showLines,spec,focusRequest,access,hatchOpen,xray,hidden,steps,stage,touring]);

    const choose = (next:ViewMode) => {
        if (next==='joint' && active<0) onPick(0);
        if (next==='joint' || next==='assembled') hide([]);
        setXray(false);
        setStage(-1);
        setPlay(false);
        setSolo(false);
        setView(next);
        setRotating(false);
    };
    const label=page===9?'시스템비계':'시스템동바리';
    useEffect(()=>{
        if (!snapshotRef) return;
        snapshotRef.current=async()=>ready ? renderer.current?.capture(label,'카탈로그 참고 이미지') : undefined;
        return ()=>{snapshotRef.current=undefined;};
    },[ready,label,snapshotRef]);
    const capture=async()=>{
        if (!renderer.current) return;
        const detail=spec && !touring && !hidden.includes(active) && (solo || active>=0 || showLines) ? describeSpec(spec,solo) : undefined;
        const state=touring ? '조립 예시 '+(stage+1)+'/'+steps.length+' '+steps[stage].name :
            solo ? '단독' : view==='joint' ? '결합부'+(xray?' 투시':'') : '분해 '+level+'%';
        const notes=detail ? [detail.title, state, '카탈로그 '+detail.source] : [state];
        if (hidden.length) notes.push('일부 부재 숨김');
        const blob=await renderer.current.capture(label,notes.join(' · '));
        saveBlob(blob,'청연ENG_'+label+'_'+(detail?.title || '조립도')+'.png');
    };
    const onKey=(event:React.KeyboardEvent)=>{
        const api=renderer.current;
        if(!api || cover) return;
        switch(event.key) {
            case 'ArrowLeft': api.turn(-.2,0); break;
            case 'ArrowRight': api.turn(.2,0); break;
            case 'ArrowUp': api.turn(0,.14); break;
            case 'ArrowDown': api.turn(0,-.14); break;
            case '+': case '=': api.magnify(1.2); break;
            case '-': api.magnify(1/1.2); break;
            case 'Home': api.reset(); break;
            default: return;
        }
        event.preventDefault();
    };
    return <div className="mc-viewer" ref={viewer} tabIndex={-1} role={full?'dialog':'group'} aria-modal={full || undefined}
        aria-label={label+' 구조 살펴보기'} data-cover={cover} data-ready={ready} data-solo={solo} data-full={full} data-clean={full && clean}>
        {ready && !cover && <div className="mc-view-bar">
            {full && <>
                <label className="mc-chooser">
                    <span>{active<0 ? '부재 선택' : partName}</span><ChevronDown aria-hidden="true"/>
                    <select aria-label="부재 선택" value={active} onChange={e=>onPick(Number(e.target.value))}>
                        <option disabled value={-1}>부재 선택</option>
                        {steps.map(({part,name})=><option key={part} value={part}>{name}</option>)}
                    </select>
                </label>
                {onAccess && accessChoice && <label className="mc-chooser">
                    <span>{accessChoice[0]}</span><ChevronDown aria-hidden="true"/>
                    <select aria-label="승강 방식" value={accessChoice[1]} onChange={e=>onAccess(Number(e.target.value))}>
                        {accessOptions.map(([text,i])=><option key={i} value={i}>{text}</option>)}
                    </select>
                </label>}
                <button type="button" aria-label={clean?'조작 도구 보기':'조작 도구 숨기기'} onClick={toggleTools}>
                    {clean?<Eye/>:<EyeOff/>}
                </button>
            </>}
            <button type="button" ref={button} className="mc-full-toggle" aria-label={full?'전체화면 종료':'전체화면'} onClick={toggle}>
                {full?<Minimize/>:<><Maximize/>전체화면</>}
            </button>
        </div>}
        {!ready && fallback}
        {!flat && status==='loading' && <span className="cy-wait" aria-label="3D 준비 중"/>}
        {!flat && <div className="mc-projection">
          <div className="mc-model-stage">
            <canvas ref={canvas} aria-label={label+' 3D 개념도'} role="img" tabIndex={cover ? undefined : 0}
                onKeyDown={onKey} title={cover ? undefined : '드래그로 회전 · 두 손가락 또는 클릭 후 휠로 확대 · 방향키와 +/− 지원'} />
            {ready && showLines && spec && <svg ref={overlay} className="mc-measure-lines" role="img"
                aria-label={partName+' '+spec.dimensions(solo).map(d=>d.text).join(', ')}>
                {spec.dimensions(solo).map(d=><g key={d.axis}>
                    <path /><rect rx="5" height="22" /><text textAnchor="middle">{d.text}</text>
                </g>)}
            </svg>}
          </div>
          {ready && view==='joint' && xray && <div className="mc-scale-note">
              결합 위치를 보여 주는 투시 예시 · 실제 제품별 형상은 다를 수 있습니다
          </div>}
          {ready && showLines && spec && <div className="mc-scale-note">
              {spec.model && <strong>{spec.model} · </strong>}카탈로그 치수 · 축척 무관
          </div>}
        </div>}
        {ready && <>
            {!full && <div className="mc-model-label">{touring || hidden.includes(active) ? label : access==='stairs' && !solo && active===8 && view!=='joint' ? '워킹타워' :
                active >= 0 || solo || lines ? partName : label} · {solo?'단독':view==='joint'?'결합부':'3D 예시'}</div>}
            <div className="mc-model-actions">
                <button type="button" disabled={touring} aria-label={rotating?'자동 회전 정지':'자동 회전 시작'} onClick={()=>setRotating(v=>!v)}>
                    {rotating?<Pause />:<Play />}
                </button>
                {!cover && <>
                    <button type="button" aria-label="왼쪽으로 회전" onClick={()=>renderer.current?.turn(-.4,0)}><ArrowLeft /></button>
                    <button type="button" aria-label="오른쪽으로 회전" onClick={()=>renderer.current?.turn(.4,0)}><ArrowRight /></button>
                    <button type="button" aria-label="모델 확대" onClick={()=>renderer.current?.magnify(1.25)}><ZoomIn /></button>
                    <button type="button" aria-label="모델 축소" onClick={()=>renderer.current?.magnify(.8)}><ZoomOut /></button>
                </>}
                <button type="button" aria-label={cover?'조립 다시 보기':'기본 시점으로 복귀'} onClick={()=>{
                    choose('assembled');
                    renderer.current?.reset();
                    if(cover) renderer.current?.replay();
                }}><RotateCcw /></button>
            </div>
            {!cover && <StudioTools items={steps} layerIds={solo || view==='joint' ? [] : page===5 ? [2,6] : access==='stairs' ? [2,4] : [2,3,4,6,7]}
                hidden={hidden} toggle={id=>{
                    setRotating(false);
                    hide(prev=>prev.includes(id) ? prev.filter(i=>i!==id) : [...prev,id]);
                    renderer.current?.reset();
                }}
                stage={touring ? stage : -1} advance={advance} play={play} setPlay={setPlay}
                preset={key=>{setRotating(false);setPlay(false);renderer.current?.preset(key);}} capture={capture} />}
            {!cover && !touring && <div className="mc-inspect" role="group" aria-label="부재 살펴보기">
                <button type="button" aria-pressed={solo} onClick={()=>{
                    if (!solo && active<0) onPick(0);
                    choose('assembled');
                    setSolo(!solo);
                }}><Scan aria-hidden="true" />{solo?'전체 보기':'부재만 보기'}</button>
                {access==='hatch' && (!solo || active===6) && <button type="button" className="mc-lid"
                    onClick={()=>{setRotating(false);setHatchOpen(open=>!open);}}>{hatchOpen?'해치 닫기':'해치 열기'}</button>}
                {view==='joint' ? <button type="button" className="mc-xray" aria-pressed={xray} onClick={()=>setXray(v=>!v)}>투시 보기</button>
                    : spec && <button type="button" aria-pressed={!!showLines} onClick={()=>{
                    if (!showLines && active<0) onPick(0);
                    hide([]);
                    setRotating(false);
                    onLines?.(!showLines);
                }}><Ruler aria-hidden="true" />치수선</button>}
            </div>}
            {!cover && !touring && <div className="mc-explode" data-disabled={solo}>
                <label htmlFor={sliderId}>분해 정도</label>
                <input id={sliderId} type="range" min={0} max={100} step={1} value={level}
                    aria-valuetext={level+'%'} disabled={solo} onChange={e=>choose(e.currentTarget.valueAsNumber)} />
                <output htmlFor={sliderId} aria-live="off">{solo?'단독':level+'%'}</output>
            </div>}
            {!cover && !touring && <div className="mc-views" role="group" aria-label="구조 보기">
                <button type="button" aria-pressed={!solo && !level && view!=='joint'} onClick={()=>choose('assembled')}>
                    {level || solo ? '재조립' : '조립'}
                </button>
                <button type="button" aria-pressed={level===100} onClick={()=>choose('expanded')}>분해</button>
                <button type="button" aria-pressed={view==='joint'} onClick={()=>choose('joint')}>결합부 확대</button>
            </div>}
        </>}
        {!cover && !full && status!=='failed' && <button type="button" className="mc-view-switch" aria-label={flat?'3D 보기':'그림 보기'} onClick={()=>{
            setStatus('loading');
            setFlat(!flat);
            choose('assembled');
        }}>{flat?<><Box />3D 보기</>:<><Image /><span>그림 보기</span></>}</button>}
        {!cover && status==='failed' && <p role="status">이 환경에서는 2D 조립도로 표시합니다.</p>}
    </div>;
}
