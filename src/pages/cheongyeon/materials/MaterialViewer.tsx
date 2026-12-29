import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Box, Image, Pause, Play, RotateCcw, Ruler, Scan, ZoomIn, ZoomOut } from 'lucide-react';
import type { PartSpec } from './partSpecs';
import type { SystemPage } from './materialRig';
import type { Access } from './catalog';
import type { createMaterialScene, ViewMode } from './materialScene';
import './MaterialViewer.css';

type Renderer = ReturnType<typeof createMaterialScene>;
type Props = {
    page:SystemPage;
    access?:Access;
    active?:number;
    partName?:string;
    onPick:(part:number)=>void;
    cover?:boolean;
    spec?:PartSpec;
    lines?:boolean;
    focusRequest?:number;
    assemblyRequest?:number;
    onLines?:(show:boolean)=>void;
    fallback:React.ReactNode;
};

function prefersIllustration() {
    const device = navigator as Navigator & {deviceMemory?:number;connection?:{saveData?:boolean}};
    return device.connection?.saveData || (device.deviceMemory ?? 8)<4 ||
        (device.hardwareConcurrency || 8)<4 || !window.WebGL2RenderingContext || !window.IntersectionObserver;
}

export function MaterialViewer({page,active=-1,partName,onPick,cover=false,fallback,spec,lines,onLines,focusRequest=0,assemblyRequest=0,access='deck'}:Props) {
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
    const [flat,setFlat]=useState(prefersIllustration);
    const [status,setStatus]=useState<'loading'|'ready'|'failed'>('loading');
    const ready=status==='ready' && !flat;
    useEffect(()=>{
        if (cover || access!=='hatch' || window.innerWidth>900) return;
        // Align after the site has reset the page scroll. The first pass
        // brings lazy 3D into view. Repeat once the canvas replaces the image.
        const frame=requestAnimationFrame(()=>{
            const panel=viewer.current;
            const station=panel?.closest<HTMLElement>('.mc-station');
            if (!panel || !station) return;
            const rect=panel.getBoundingClientRect();
            if (rect.bottom<=0) return;
            const inset=parseFloat(getComputedStyle(panel).scrollMarginTop)||0;
            const fits=rect.bottom-station.getBoundingClientRect().top+inset<=window.innerHeight;
            const target=!ready || fits ? station : panel;
            target.scrollIntoView?.({block:'start',behavior:'instant'});
            const focus=document.activeElement;
            if (focus && station.contains(focus) && !panel.contains(focus) &&
                focus.getBoundingClientRect().top<inset) panel.focus({preventScroll:true});
        });
        return ()=>cancelAnimationFrame(frame);
    },[ready,access,cover,focusRequest,assemblyRequest,lines,hatchOpen]);
    useEffect(()=>{
        if (assemblyRequest) {
            setSolo(false);
            setRotating(false);
            setView('assembled');
            setHatchOpen(true);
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
                renderer.current=mount(element,{page,intro:cover,pick:i=>pick.current(i),stop:()=>setRotating(false),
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
            mode:view,spinning:rotating,part:solo || lines || view==='joint' ? Math.max(active,0) : active,solo,focusRequest,
            overlay:lines ? overlay.current : null, spec,access,hatchOpen,
        });
    },[ready,view,rotating,active,solo,lines,spec,focusRequest,access,hatchOpen]);

    const choose = (next:ViewMode) => {
        if (next==='joint' && active<0) onPick(0);
        setSolo(false);
        setView(next);
        setRotating(false);
    };
    const label=page===9?'시스템비계':'시스템동바리';
    return <div className="mc-viewer" ref={viewer} tabIndex={-1} role="group" aria-label={label+' 구조 살펴보기'} data-cover={cover} data-ready={ready} data-solo={solo}>
        {!ready && fallback}
        {!flat && <div className="mc-model-stage">
            <canvas ref={canvas} aria-label={label+' 3D 개념도'} role="img" />
            {ready && lines && spec && <svg ref={overlay} className="mc-measure-lines" role="img"
                aria-label={partName+' '+spec.dimensions(solo).map(d=>d.text).join(', ')}>
                {spec.dimensions(solo).map(d=><g key={d.axis}>
                    <path /><rect rx="5" height="22" /><text textAnchor="middle">{d.text}</text>
                </g>)}
            </svg>}
        </div>}
        {ready && <>
            <div className="mc-model-label">{access==='stairs' && !solo && active===8 && view!=='joint' ? '워킹타워' :
                active >= 0 || solo || lines ? partName : label} · {solo?'단독':view==='joint'?'결합부':'3D 예시'}</div>
            {lines && spec && <div className="mc-scale-note">
                {spec.model && <strong>{spec.model} · </strong>}카탈로그 치수 · 축척 무관
            </div>}
            <div className="mc-model-actions">
                <button type="button" aria-label={rotating?'자동 회전 정지':'자동 회전 시작'} onClick={()=>setRotating(v=>!v)}>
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
            {!cover && <div className="mc-inspect" role="group" aria-label="부재 살펴보기">
                <button type="button" aria-pressed={solo} onClick={()=>{
                    if (!solo && active<0) onPick(0);
                    choose('assembled');
                    setSolo(!solo);
                }}><Scan aria-hidden="true" />{solo?'전체 보기':'부재만 보기'}</button>
                {access==='hatch' && (!solo || active===6) && <button type="button" className="mc-lid"
                    onClick={()=>{setRotating(false);setHatchOpen(open=>!open);}}>{hatchOpen?'해치 닫기':'해치 열기'}</button>}
                {spec && <button type="button" aria-pressed={!!lines} onClick={()=>{
                    if (!lines && active<0) onPick(0);
                    onLines?.(!lines);
                }}><Ruler aria-hidden="true" />치수선</button>}
            </div>}
            {!cover && <div className="mc-explode" data-disabled={solo}>
                <label htmlFor={sliderId}>분해 정도</label>
                <input id={sliderId} type="range" min={0} max={100} step={1} value={level}
                    aria-valuetext={level+'%'} disabled={solo} onChange={e=>choose(e.currentTarget.valueAsNumber)} />
                <output htmlFor={sliderId} aria-live="off">{solo?'단독':level+'%'}</output>
            </div>}
            {!cover && <div className="mc-views" role="group" aria-label="구조 보기">
                <button type="button" aria-pressed={!solo && !level && view!=='joint'} onClick={()=>choose('assembled')}>
                    {level || solo ? '재조립' : '조립'}
                </button>
                <button type="button" aria-pressed={level===100} onClick={()=>choose('expanded')}>분해</button>
                <button type="button" aria-pressed={view==='joint'} onClick={()=>choose('joint')}>결합부 확대</button>
            </div>}
        </>}
        {!cover && status!=='failed' && <button type="button" className="mc-view-switch" onClick={()=>{
            setStatus('loading');
            setFlat(!flat);
            choose('assembled');
        }}>{flat?<><Box />3D 보기</>:<><Image />그림 보기</>}</button>}
        {!cover && status==='failed' && <p role="status">이 환경에서는 2D 조립도로 표시합니다.</p>}
    </div>;
}
