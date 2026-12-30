import React, { useEffect, useRef, useState } from 'react';
import { useMotionPlan } from '../showcase/content';
import { StageDialog, useStage } from '../showcase/Stage';
import type { SitePose, SiteView, siteScene } from './siteScene';
import type { SystemPage } from './materialRig';
import './SiteTour.css';
const SmartField=React.lazy(()=>import('./field/SmartField'));

export const phases=['자재 반입','부재 조립','골조와 가설 구조','해체'];
export function Construction({pose}:{pose:SitePose}) {
    const element=useRef<HTMLCanvasElement>(null);
    const scene=useRef<ReturnType<typeof siteScene>>();
    const [state,set]=useState('loading');
    const latest=useRef(pose);
    latest.current=pose;
    useEffect(()=>{
        let live=true;
        const fallback=()=>set('flat');
        const canvas=element.current!;
        canvas.addEventListener('webglcontextlost',fallback);
        void import('./siteScene').then(({siteScene})=>{
            if(!live) return;
            scene.current=siteScene(canvas);
            scene.current.set(latest.current); set('ready');
        }).catch(()=>{ if(live) fallback(); });
        return ()=>{live=false;canvas.removeEventListener('webglcontextlost',fallback);scene.current?.dispose();};
    },[]);
    useEffect(()=>scene.current?.set(pose),[pose]);
    return <div className="cy-site-window">
        <canvas ref={element} aria-label="골조 내부 동바리와 외부 비계 3D 개념도"/>
        {state==='loading' && <span className="cy-wait"/>}
        {state==='flat' && <figure><img alt="카탈로그 조립 예시" src={'/company-materials/'+pose.page+'-'+(pose.page===5?'beam':'deck')+'.webp'}/>
            <figcaption>3D 대신 원본 조립 예시를 표시합니다.</figcaption></figure>}
        {state==='ready' && !['계단','발판'].includes(pose.view) && <div className="cy-row">
            <button aria-label="현장 확대" onClick={()=>scene.current?.zoom(1.22)}>＋</button>
            <button aria-label="현장 축소" onClick={()=>scene.current?.zoom(.82)}>−</button>
        </div>}
    </div>;
}

function Tour({page,back}:{page:SystemPage;back?:()=>void}) {
    const plan=useMotionPlan('materials');
    const stage=useStage(4,5100/plan.speed,plan.auto?0:2,plan.auto);
    const [view,show]=useState<SiteView>(page===5?'단면':'전체');
    const [travel,walk]=useState(0);
    const walking=view==='발판'||view==='계단';
    return <div ref={stage.ref} className="cy-tour">
        <div className="cy-tour-title">{back?<button type="button" className="cy-action" onClick={back}>설치 체험으로 돌아가기</button>:<strong>가상 시공 체험관</strong>} <small>연출용 개념도 · 시공 절차와 설계 기준은 별도 확인</small></div>
        <Construction pose={{view,travel,phase:stage.index,page,running:stage.running}}/>
        <div className="cy-tour-panel">
            <div className="cy-row">{(['전체','단면','발판','계단'] as const).map(v=>
                <button key={v} aria-pressed={v===view} onClick={()=>{show(v); stage.select(2);walk(0);}}>
                    {v==='단면'?'내부 단면':v==='전체'?v:v+' 시점'}</button>)}</div>
            {walking?<label>시점 이동 <input aria-label="작업자 시점 이동" type="range" min={0} max={1} step=".01" value={travel} onChange={e=>walk(+e.target.value)}/></label>:
                <div className="cy-row">{phases.map((label,i)=><button key={label} aria-pressed={stage.index===i}
                    onClick={()=>{stage.select(i);if(i===0)show('전체');}}>{label}</button>)}</div>}
            <div className="cy-row"><button onClick={()=>{
                if(!stage.playing){show('전체');stage.set(0);} stage.toggle(!stage.playing);
            }}>{stage.playing?'공정 정지':'공정 재생'}</button><small>드래그하여 둘러보기</small></div>
        </div>
    </div>;
}

// Reserve space immediately, then load WebGL once as the section approaches the viewport.
// Keep it mounted while scrolling so manual assembly and the camera are preserved.
export function InlineSiteTour({page}:{page:SystemPage}){
    const frame=useRef<HTMLDivElement>(null);
    const [loaded,load]=useState(false);
    const [classic,mode]=useState(false);
    useEffect(()=>{
        if(!window.IntersectionObserver){load(true);return;}
        const observer=new IntersectionObserver(entries=>{
            if(entries.some(entry=>entry.isIntersecting)){
                observer.disconnect();
                load(true);
            }
        },{rootMargin:'240px 0px'});
        observer.observe(frame.current!);
        return ()=>observer.disconnect();
    },[]);
    const loading=<span className="cy-wait" role="status" aria-label="3D 체험관 불러오는 중"/>;
    return <div ref={frame} className="cy-inline-tour" role="group" aria-label="3D 시공 체험">
        {!loaded?loading:classic?<Tour page={page} back={()=>mode(false)}/>:
            <React.Suspense fallback={loading}>
                <SmartField page={page} projectId={0} classic={()=>mode(true)} embedded/>
            </React.Suspense>}
    </div>;
}

export function SiteTour({page}:{page:SystemPage}){
    const [projectId]=useState(()=>Number(new URLSearchParams(window.location.search).get('tour'))||0);
    const [open,set]=useState(Boolean(projectId));
    const [classic,mode]=useState(false);
    return <><button type="button" className="cy-action cy-tour-open" onClick={()=>set(true)}>가상 시공 체험관</button>
        {open && <StageDialog title="가상 시공 체험관" close={()=>{set(false);mode(false);}}>
            {classic?<Tour page={page}/>:<React.Suspense fallback={<span className="cy-wait"/>}>
                <SmartField page={page} projectId={projectId} classic={()=>mode(true)}/>
            </React.Suspense>}
        </StageDialog>}</>;
}
