import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Eye, EyeOff, Minus, Pause, Play, Plus, RotateCcw, Settings2, X } from 'lucide-react';
import { useProjects, useMotionPlan } from '../../showcase/content';
import { saveBlob } from '../StudioTools';
import { figure } from '../catalog';
import { FieldState, View, Building, buildings, clamp, lightNames, qualities, story, views, walking } from './model';
import type { fieldRenderer } from './renderer';
import { MaterialPanel } from './MaterialPanel';
import { Operations, ProjectPanel } from './ProjectPanel';
import './SmartField.css';

type Engine=ReturnType<typeof fieldRenderer>;
const panels=['시점','자재','프로젝트','ERP','설정'] as const;
type Panel=typeof panels[number];
const modes:Record<View,string>={전체:'전체',드론:'드론',현장소장:'현장소장',발판:'발판 시점',계단:'계단 시점',단면:'내부 단면',자재:'자재'};
const two=(v:number)=>String(v).padStart(2,'0');
const actions=['공정 재생','공정 정지'];
const reduced=()=>Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

function Stick({api}:{api:React.MutableRefObject<Engine|undefined>}){
    const knob=useRef<HTMLSpanElement>(null);
    const move=(e:React.PointerEvent<HTMLDivElement>)=>{
        if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
        const r=e.currentTarget.getBoundingClientRect();
        const x=e.clientX-r.x-r.width/2,y=e.clientY-r.y-r.height/2;
        const radius=Math.max(Math.hypot(x,y),r.width*.35);
        knob.current!.style.transform='translate('+x/radius*27+'px,'+y/radius*27+'px)';
        api.current?.nav.joystick(x/radius,-y/radius);
    };
    const end=()=>{if(knob.current)knob.current.style.transform='';api.current?.nav.joystick(0,0);};
    return <div className="cyf-stick" role="group" aria-label="이동 조이스틱" onPointerDown={e=>{
        e.currentTarget.setPointerCapture(e.pointerId);move(e);
    }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}><span ref={knob}/></div>;
}

export default function SmartField({page,projectId,classic}:{page:5|9;projectId:number;classic:()=>void}){
    const plan=useMotionPlan('materials');
    const {ordered}=useProjects();
    const [id,select]=useState(projectId);
    const project=ordered.find(p=>p.id===id);
    const [state,update]=useState<FieldState>(()=>{
        const start=plan.auto&&!reduced();
        return {type:'apartment',time:1,quality:0,view:start?'전체':page===5?'단면':'전체',level:1,system:page,
            part:0,lid:false,xray:false,progress:start?0:7,playing:start,travel:0,reset:0,opacity:1};
    });
    const [current,clock]=useState(state.progress);
    const [travel,step]=useState(0);
    const [speed,rate]=useState<number>(plan.speed);
    const [panel,show]=useState<Panel|null>(projectId?'프로젝트':null);
    const [items,store]=useState<string[]>([]);
    const [hidden,hide]=useState(false);
    const [status,ready]=useState<'loading'|'ready'|'failed'>('loading');
    const [notice,tell]=useState('');
    const canvas=useRef<HTMLCanvasElement>(null);
    const api=useRef<Engine>();
    const initial=useRef(state);
    const phase=Math.min(8,Math.floor(current));
    const cruise=state.view==='드론'||walking(state.view);
    const room=buildings[state.type];
    const set=useCallback((patch:Partial<FieldState>)=>{
        update(s=>({...s,...patch}));
    },[]);
    const pick=useCallback((system:5|9,part:number)=>{
        show('자재');hide(false);clock(7);
        update(s=>({...s,system,part,view:'자재',progress:7,playing:false,xray:false,lid:false,reset:s.reset+1}));
    },[]);
    useEffect(()=>{
        let live=true;
        const fail=()=>{if(live)ready('failed');};
        ready('loading');
        void import('./renderer').then(({fieldRenderer})=>{
            if(!live||!canvas.current)return;
            api.current=fieldRenderer(canvas.current,{...initial.current,type:state.type},{
                tick:(p,dist)=>{clock(p);step(dist);},pick,fail,
            });
            ready('ready');
        }).catch(fail);
        return ()=>{live=false;api.current?.dispose();api.current=undefined;};
    },[state.type,pick]);
    useEffect(()=>{if(status==='ready')api.current?.set(state,speed);},[state,status,speed]);
    useEffect(()=>{
        if(!notice)return;
        const timer=setTimeout(()=>tell(''),3200);
        return ()=>clearTimeout(timer);
    },[notice]);
    const reset=(patch:Partial<FieldState>)=>{
        set({...patch,reset:state.reset+1,travel:0});
        step(0);
    };
    const changeType=(type:Building)=>{
        reset({type,level:1,view:'전체',progress:7,playing:false,xray:false,lid:false});clock(7);
    };
    const view=(v:View)=>{
        show(v==='자재'?'자재':null);
        reset({view:v,progress:7,playing:false,xray:false,level:1,lid:false});clock(7);
    };
    const seek=(p:number,play=false)=>{
        if(panel==='자재')show(null);
        const progress=clamp(p,0,8.999);
        reset({view:'전체',playing:play,progress,xray:false,lid:false});clock(progress);
    };
    const start=()=>{
        if(state.playing)set({playing:false,progress:api.current?.current()??current});
        else {
            show(null);
            if(state.view==='전체'&&current<8.98&&current!==7)set({progress:current,playing:true});
            else seek(0,true);
        }
    };
    const open=(p:Panel)=>{
        if(p===panel){show(null);return;}
        if(p==='자재'){pick(state.system,state.part);return;}
        if(state.playing && p!=='ERP')set({playing:false,progress:api.current?.current()??current});
        show(p);
    };
    const download=async()=>{
        try{
            const file=await api.current?.snapshot();
            if(file)saveBlob(file,'청연ENG_'+room.name+'_가상시공예시.png');
        }catch{tell('사진을 저장하지 못했습니다.');}
    };
    const modeButtons=(list:readonly View[])=>list.map(v=><button key={v} aria-pressed={state.view===v} onClick={()=>view(v)}>{modes[v]}</button>);
    const adjust=(d:number)=>state.view==='드론'?api.current?.nav.rise(d):api.current?.nav.magnify(d>0?1.22:.82);
    const activePhase=state.view==='전체';
    const controlText=actions[Number(state.playing)];
    return <div className="cyf" data-panel={!!panel} data-clean={hidden}>
        <header>
            <div className="cyf-brand"><b>CY</b><div><strong>청연ENG 3D 스마트 건설현장</strong>
                <small>가상 시공 체험관 · 연출 예시{project?' / '+project.name:''}</small></div></div>
            {!hidden&&<div className="cyf-options">
                <select aria-label="건물 유형" value={state.type} onChange={e=>changeType(e.target.value as Building)}>
                    {(Object.keys(buildings) as Building[]).map(k=><option key={k} value={k}>{buildings[k].name}</option>)}</select>
                <select aria-label="시간대" value={state.time} onChange={e=>set({time:+e.target.value})}>
                    {lightNames.map((n,i)=><option key={n} value={i}>{n}</option>)}</select></div>}
            <button className="cyf-icon" aria-label={hidden?'도구 보기':'도구 숨기기'} onClick={()=>{show(null);hide(!hidden);}}>{hidden?<Eye/>:<EyeOff/>}</button>
        </header>
        <main>
            <div className="cyf-view">
                <canvas ref={canvas} tabIndex={0} onKeyDown={e=>{
                    if(e.ctrlKey||e.altKey||e.metaKey)return;
                    if(/^[1-7]$/.test(e.key))view(views[Number(e.key)-1]);
                    if(e.key===' '&&!e.repeat){e.preventDefault();start();}
                }} aria-label="가상 현장 3D 공간" title="드래그로 회전 · 휠 또는 두 손가락으로 확대"/>
                {status==='loading'&&<span className="cy-wait"/>}
                {status==='failed'&&<div className="cyf-fallback"><img alt="원본 카탈로그 조립 예시" src={figure(page===5?'5-beam':'9-deck')}/>
                    <p>3D를 표시할 수 없어 조립 그림을 표시합니다.</p><button onClick={classic}>기존 간편 보기</button></div>}
                {!hidden&&status==='ready'&&<>
                    <div className="cyf-pin"><i/>{room.name}　/　{modes[state.view]}{['발판','단면'].includes(state.view)?' · '+state.level+'층':''}</div>
                    <div className="cyf-camera">
                        <button aria-label="카메라 초기화" onClick={()=>reset({})}><RotateCcw/></button>
                        {[1,-1].map(d=><button key={d} aria-label={state.view==='드론'?(d>0?'드론 상승':'드론 하강'):(d>0?'현장 확대':'현장 축소')}
                            onPointerDown={e=>{if(state.view==='드론'){e.currentTarget.setPointerCapture(e.pointerId);adjust(d);}}}
                            onLostPointerCapture={()=>api.current?.nav.rise(0)}
                            onClick={()=>{if(state.view!=='드론')adjust(d);}}>{d>0?<Plus/>:<Minus/>}</button>)}
                        <button aria-label="현재 장면 저장" onClick={download}><Camera/></button>
                    </div>
                    {cruise&&!panel&&<Stick api={api}/>}
                    {!panel&&<div className="cyf-level">
                        {(state.view==='단면'||state.view==='발판'||state.view==='현장소장')&&
                            <select aria-label={state.view==='현장소장'?'주요 시공 부위':'관람 층'} value={state.level}
                                onChange={e=>reset({level:+e.target.value})}>
                                {state.view==='현장소장'?['전면 발판','측면 비계','해치','워킹타워'].map((v,i)=><option value={i+1} key={v}>{v}</option>):
                                    Array.from({length:room.floors},(_,i)=><option key={i} value={i+1}>{i+1}층</option>)}
                            </select>}
                        {state.view==='단면'&&<label className="cyf-opacity">골조
                            <input type="range" aria-label="골조 불투명도" min={0} max={1} step=".05" value={state.opacity} onChange={e=>set({opacity:+e.target.value})}/>
                        </label>}
                        {state.view==='발판'&&state.level===1&&<button onClick={()=>set({lid:!state.lid})}>{state.lid?'해치 닫기':'해치 열기'}</button>}
                    </div>}
                    {notice&&<span className="cyf-notice" role="status">{notice}</span>}
                </>}
            </div>
            {panel&&<aside aria-label={panel+' 도구'}>
                <div className="cyf-panel-head"><h3>{panel==='ERP'?'현장 운영 · ERP':panel}</h3><button className="cyf-icon" aria-label="도구 패널 닫기" onClick={()=>show(null)}><X/></button></div>
                {panel==='시점'&&<><div className="cyf-options">{modeButtons(views)}</div>
                    <p>화면을 드래그해 둘러보거나 부재를 눌러 상세 규격을 확인하세요. 확대는 두 손가락 또는 마우스 휠로 조작합니다.</p>
                    <p>드론은 조이스틱과 상승·하강 버튼으로 이동합니다. 발판과 계단에서는 조이스틱을 앞뒤로 움직이세요.</p>
                    <small>PC에서는 화면을 클릭한 뒤 WASD 또는 방향키로 이동하고 Q·E로 드론 높이를 조절합니다. 숫자 1~7은 위 시점 순서로 전환하고 스페이스바는 재생·정지합니다.</small>
                    <button onClick={classic}>기존 간편 보기</button></>}
                {panel==='자재'&&<MaterialPanel key={state.system+'-'+state.part} state={state} set={set}
                    items={items} update={store} snapshot={async()=>api.current?.snapshot()}/>}
                {panel==='프로젝트'&&<ProjectPanel project={project} rows={ordered} select={value=>{
                    select(value);
                    const system=ordered.find(p=>p.id===value)?.system;
                    if(system)set({system,part:0,lid:false,xray:false});
                }} type={state.type} change={changeType}/>}
                {panel==='ERP'&&<Operations phase={phase}/>}
                {panel==='설정'&&<>
                    <label>그래픽 품질<select value={state.quality} onChange={e=>set({quality:+e.target.value})}>
                        {qualities.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
                    <label>관람 속도<select value={speed} onChange={e=>rate(+e.target.value)}>
                        {[.5,.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}배</option>)}</select></label>
                    <button onClick={()=>{show(null);seek(0,true);}}>처음부터 자동 관람</button>
                    <button onClick={classic}>기존 간편 보기</button>
                    <p>장면은 설명용 예시입니다. 실제 구조 검토나 시공 절차에 사용할 수 없습니다.</p>
                </>}
            </aside>}
        </main>
        {!hidden&&<footer>
            <div className="cyf-caption"><strong>{activePhase?two(phase+1)+'　'+story[phase][0]:modes[state.view]}</strong>
                <span>{activePhase?story[phase][1]:state.view==='현장소장'?'주요 시공 부위를 선택해 가까이 살펴보세요.':cruise?'드래그로 둘러보기 · 조이스틱 또는 WASD로 이동':'부재를 선택해 결합부와 카탈로그 규격을 확인하세요.'}</span></div>
            {walking(state.view)?<input aria-label="작업자 시점 이동" type="range" min={0} max={1} step=".001" value={travel}
                onChange={e=>{step(+e.target.value);api.current?.nav.walk(+e.target.value);}}/>:
                <input aria-label="공정 위치" type="range" min={0} max={8.999} step=".001" value={current} onChange={e=>seek(+e.target.value)}/>}
            <div className="cyf-controls">
                <div className="cyf-play">
                    <button aria-label="이전 공정" onClick={()=>seek(((phase+8)%9)+.93)}><ChevronLeft/></button>
                    <button className="cyf-accent" aria-label={controlText} onClick={start}>{state.playing?<Pause/>:<Play/>}<span>{controlText}</span></button>
                    <button aria-label="다음 공정" onClick={()=>seek((phase+1)%9+.93)}><ChevronRight/></button>
                    <select aria-label="공정 선택" value={phase} onChange={e=>seek(+e.target.value+.92)}>
                        {story.map(([n],i)=><option key={n} value={i}>{two(i+1)} · {n}</option>)}</select>
                </div>
                <div className="cyf-views">{modeButtons(['전체','단면','발판','계단'])}</div>
                <div className="cyf-tools">{panels.map(p=><button key={p} aria-label={p} aria-pressed={p===panel} onClick={()=>open(p)}>
                    {p==='설정'?<Settings2/>:p}</button>)}</div>
            </div>
            <small>가상 모형 · 실제 시공 절차와 설계 기준은 별도 확인</small>
        </footer>}
    </div>;
}
