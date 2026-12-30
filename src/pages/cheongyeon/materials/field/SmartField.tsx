import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Eye, EyeOff, Minus, Pause, Play, Plus, RotateCcw, Settings2, X } from 'lucide-react';
import { useProjects, useMotionPlan } from '../../showcase/content';
import { saveBlob } from '../StudioTools';
import { figure } from '../catalog';
import { FieldState, View, Building, buildings, clamp, lightNames, qualities, story, views, walking } from './model';
import { sceneAt, resume } from './installation';
import type { FitHint } from './fitting';
import type { fieldRenderer } from './renderer';
import { MaterialPanel } from './MaterialPanel';
import { ProjectPanel } from './ProjectPanel';
import './SmartField.css';

type Engine=ReturnType<typeof fieldRenderer>;
const toolbarPanels=['시점','자재','설정'] as const;
// The public project link opens its detail panel directly, outside the toolbar.
type Panel=typeof toolbarPanels[number]|'프로젝트';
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

export default function SmartField({page,projectId,classic,embedded=false}:{page:5|9;projectId:number;classic:()=>void;embedded?:boolean}){
    const plan=useMotionPlan('materials');
    const {ordered}=useProjects();
    const [id,select]=useState(projectId);
    const project=ordered.find(p=>p.id===id);
    const [state,update]=useState<FieldState>(()=>{
        const start=plan.auto&&!reduced();
        return {type:'apartment',time:1,quality:0,view:'전체',workshop:!projectId,reverse:false,macro:false,level:1,system:page,
            part:0,lid:false,xray:false,progress:projectId?4:0,playing:start&&!projectId,travel:0,reset:0,opacity:1};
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
    const guide=useRef<HTMLDivElement>(null);
    const [hint,setHint]=useState<FitHint>();
    const complete=useRef<(h:FitHint)=>void>(()=>{});
    const api=useRef<Engine>();
    const initial=useRef(state);
    const phase=Math.min(story.length-1,Math.floor(current));
    const work=state.workshop?sceneAt(state.system,current,state.reverse):null;
    const manual=!!work&&state.direct!==undefined;
    const finished=manual&&work?.steps.length===current;
    const act=useRef<()=>void>(()=>{});
    const finish=useCallback((progress:number)=>{
        clock(progress);
        update(s=>({...s,playing:false,progress}));
    },[]);
    const cruise=state.view==='드론'||walking(state.view);
    const room=buildings[state.type];
    const set=useCallback((patch:Partial<FieldState>)=>{
        update(s=>({...s,...patch}));
    },[]);
    const pick=useCallback((system:5|9,part:number)=>{
        show('자재');hide(false);clock(4);
        update(s=>({...s,system,part,workshop:false,direct:undefined,view:'자재',progress:4,playing:false,xray:false,lid:false,reset:s.reset+1}));
    },[]);
    useEffect(()=>{
        let live=true;
        const fail=()=>{if(live)ready('failed');};
        ready('loading');
        void import('./renderer').then(({fieldRenderer})=>{
            if(!live||!canvas.current||!guide.current)return;
            api.current=fieldRenderer(canvas.current,{...initial.current,type:state.type},{
                tick:(p,dist)=>{clock(p);step(dist);},pick,fail,finish,place:()=>act.current(),
                hint:setHint,fitted:h=>complete.current(h),
                miss:()=>tell('표시된 원까지 끌어 놓으세요.'),
            },guide.current);
            ready('ready');
        }).catch(fail);
        return ()=>{live=false;api.current?.dispose();api.current=undefined;};
    },[state.type,pick,finish]);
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
        reset({type,level:1,view:'전체',workshop:false,direct:undefined,progress:4,playing:false,xray:false,lid:false});clock(4);
    };
    const view=(v:View)=>{
        show(v==='자재'?'자재':null);
        reset({view:v,workshop:false,direct:undefined,progress:4,playing:false,xray:false,level:1,lid:false});clock(4);
    };
    const enter=(system:5|9,reverse=false)=>{
        show(null);tell('');
        reset({system,direct:manual?0:undefined,view:'전체',part:0,progress:0,playing:false,workshop:true,reverse,macro:false,single:false,xray:false,lid:false});
        clock(0);
    };
    const scrub=(progress:number,playing=false,single=false)=>{
        tell('');clock(progress);set({progress,playing,single,direct:undefined});
    };
    const directStep=(index:number,cursor=0)=>{
        if(!work)return;
        show(null);tell('');
        const progress=Math.min(work.steps.length,index);
        clock(progress);
        set({progress,playing:false,direct:cursor,macro:false,single:false});
    };
    const jump=(index:number,play=false)=>manual?directStep(index):scrub(index,play,play);
    complete.current=h=>{
        if(!work||state.direct!==h.cursor)return;
        if(h.cursor+1<h.count)directStep(work.index,h.cursor+1);
        else directStep(work.index+1);
    };
    const seek=(p:number,play=false)=>{
        if(panel==='자재')show(null);
        const progress=clamp(p,0,story.length-.001);
        reset({view:'전체',workshop:false,direct:undefined,playing:play,progress,xray:false,lid:false});clock(progress);
    };
    const start=()=>{
        if(state.playing)set({playing:false,progress:api.current?.current()??current});
        else {
            show(null);
            if(work)scrub(manual&&!finished?work.index:resume(current,work.steps.length),true,false);
            else if(state.view==='전체'&&current<story.length-.02&&current!==4)set({progress:current,playing:true});
            else seek(0,true);
        }
    };
    const once=()=>{
        if(!work||manual)return;
        if(state.playing){start();return;}
        show(null);
        scrub(resume(current,work.steps.length),true,true);
    };
    act.current=once;
    const open=(p:Panel)=>{
        if(p===panel){show(null);return;}
        if(p==='자재'){pick(state.system,work?.part??state.part);return;}
        if(state.playing)set({playing:false,progress:api.current?.current()??current});
        show(p);
    };
    const download=async()=>{
        try{
            const file=await api.current?.snapshot();
            if(file)saveBlob(file,'청연ENG_'+room.name+'_가상시공예시.png');
        }catch{tell('사진을 저장하지 못했습니다.');}
    };
    const modeButtons=(list:readonly View[])=>list.map(v=><button key={v} aria-pressed={!work&&state.view===v} onClick={()=>view(v)}>{modes[v]}</button>);
    const adjust=(d:number)=>state.view==='드론'?api.current?.nav.rise(d):api.current?.nav.magnify(d>0?1.22:.82);
    const activePhase=state.view==='전체';
    const controlText=actions[Number(state.playing)];
    const direction=state.reverse?'해체':'설치';
    const fastener=hint?.kind==='wedge'?'쐐기':'연결 핀';
    const prompt=hint?.kind==='wedge'?(state.reverse?'쐐기를 위로 끌어 빼세요.':'쐐기를 아래로 밀어 체결하세요.'):
        hint?.kind==='pin'?(state.reverse?'연결 핀을 원까지 끌어 빼세요.':'연결 핀을 빈 원까지 밀어 넣으세요.'):
            state.reverse?'민트색 부재를 원까지 끌어 빼세요.':'민트색 부재를 빈 원에 끼우세요.';
    const stepText=hint&&work?work.name+' '+(state.reverse?hint.total+1-hint.number:hint.number)+'/'+hint.total+
        (hint.kind==='member'?'':' · '+fastener+' '+(state.reverse?2-hint.end:1+hint.end)+'/2'):work?.name;
    return <div className="cyf" data-direct={manual} data-workshop={!!work} data-panel={!!panel} data-clean={hidden}>
        <header>
            <div className="cyf-brand"><b>CY</b><div><strong>{work?'청연ENG 3D 설치 체험':'청연ENG 3D 스마트 건설현장'}</strong>
                <small>가상 시공 체험관 · 연출 예시{project?' / '+project.name:''}</small></div></div>
            {!hidden&&<div className="cyf-options">
                {work?<><select aria-label="체험 자재" value={state.system} onChange={e=>enter(+e.target.value as 5|9,state.reverse)}>
                    <option value={5}>시스템동바리</option><option value={9}>시스템비계</option>
                </select>
                <button aria-pressed={!state.reverse} onClick={()=>enter(state.system)}>설치</button>
                <button aria-pressed={!!state.reverse} onClick={()=>enter(state.system,true)}>해체</button></>:<>
                <select aria-label="건물 유형" value={state.type} onChange={e=>changeType(e.target.value as Building)}>
                    {(Object.keys(buildings) as Building[]).map(k=><option key={k} value={k}>{buildings[k].name}</option>)}</select>
                <select aria-label="시간대" value={state.time} onChange={e=>set({time:+e.target.value})}>
                    {lightNames.map((n,i)=><option key={n} value={i}>{n}</option>)}</select></>}</div>}
            <button className="cyf-icon" aria-label={hidden?'도구 보기':'도구 숨기기'} onClick={()=>{show(null);hide(!hidden);}}>{hidden?<Eye/>:<EyeOff/>}</button>
        </header>
        <div className="cyf-body">
            <div className="cyf-view">
                <canvas ref={canvas} data-embedded={embedded||undefined} tabIndex={0} onKeyDown={e=>{
                    if(e.ctrlKey||e.altKey||e.metaKey)return;
                    if(/^[1-7]$/.test(e.key))view(views[Number(e.key)-1]);
                    if(e.key===' '&&!e.repeat){e.preventDefault();start();}
                }} aria-label="가상 현장 3D 공간" title={embedded?'드래그로 회전 · 확대 버튼 또는 두 손가락으로 확대':'드래그로 회전 · 휠 또는 두 손가락으로 확대'}/>
                <div ref={guide} className="cyf-fit" aria-hidden="true" hidden><i/><b/><span/></div>
                {status==='loading'&&<span className="cy-wait"/>}
                {status==='failed'&&<div className="cyf-fallback"><img alt="원본 카탈로그 조립 예시" src={figure(page===5?'5-beam':'9-deck')}/>
                    <p>3D를 표시할 수 없어 조립 그림을 표시합니다.</p><button onClick={classic}>기존 간편 보기</button></div>}
                {!hidden&&status==='ready'&&<>
                    {work?<div className="cyf-pin"><i/>{two(work.index+1)} / {two(work.steps.length)}　{work.name}</div>:<div className="cyf-pin"><i/>{room.name}　/　{modes[state.view]}{['발판','단면'].includes(state.view)?' · '+state.level+'층':''}</div>}
                    <div className="cyf-camera">
                        <button aria-label="카메라 초기화" onClick={()=>reset({progress:api.current?.current()??current,macro:false})}><RotateCcw/></button>
                        {[1,-1].map(d=><button key={d} aria-label={state.view==='드론'?(d>0?'드론 상승':'드론 하강'):(d>0?'현장 확대':'현장 축소')}
                            onPointerDown={e=>{if(state.view==='드론'){e.currentTarget.setPointerCapture(e.pointerId);adjust(d);}}}
                            onLostPointerCapture={()=>api.current?.nav.rise(0)}
                            onClick={()=>{if(state.view!=='드론')adjust(d);}}>{d>0?<Plus/>:<Minus/>}</button>)}
                        <button aria-label="현재 장면 저장" onClick={download}><Camera/></button>
                    </div>
                    {!panel&&work&&<nav className="cyf-chapters" aria-label={direction+' 단계'}>
                        {work.steps.map(([id,name],i)=>{
                            const complete=current>=i+1-.0001;
                            return <button key={id} type="button" aria-current={i===work.index?'step':undefined}
                                aria-label={name+' '+direction+(manual?' 직접 조작':' 재생')} onClick={()=>jump(i,!reduced())}>
                                <b>{complete?'✓':two(i+1)}</b><span>{name}</span>
                                {i===work.index&&<i style={{transform:'scaleX('+(manual&&hint&&!finished?hint.cursor/hint.count:work.t)+')'}}/>}
                            </button>;
                        })}
                    </nav>}
                    {!panel&&work&&<div className="cyf-install">
                        {manual?<><button className="cyf-accent" onClick={()=>directStep(finished?0:work.index)}>{finished?'처음부터':'이 단계 다시'}</button>
                            <button onClick={()=>scrub(current)}>직접 조작 종료</button></>:<>
                        <button className="cyf-direct" onClick={()=>directStep(current===work.steps.length?0:work.index)}>
                            직접 {state.reverse?'해체':'조립'}
                        </button>
                        <button className="cyf-accent" onClick={once}>{state.playing?'일시정지':current>=work.steps.length?'다시 보기':'한 단계 '+direction}</button>
                        <button aria-pressed={!!state.macro} onClick={()=>set({macro:!state.macro})}>
                            {state.macro?'전체 부재':'결합부 확대'}
                        </button></>}
                    </div>}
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
                    {notice&&!manual&&<span className="cyf-notice" role="status">{notice}</span>}
                </>}
            </div>
            {panel&&<aside aria-label={panel+' 도구'}>
                <div className="cyf-panel-head"><h3>{panel}</h3><button className="cyf-icon" aria-label="도구 패널 닫기" onClick={()=>show(null)}><X/></button></div>
                {panel==='시점'&&<><button className="cyf-accent" onClick={()=>enter(state.system)}>설치·해체 체험</button><div className="cyf-options">{modeButtons(views)}</div>
                    <p>직접 조립·해체에서는 부재와 쐐기를 하나씩 끌어 원에 맞춥니다. 빈 곳을 끌면 회전하고 두 손가락으로 확대합니다.</p>
                    <p>설치·해체 체험에서는 민트색 부재를 누르면 한 단계가 진행됩니다. 주황색 핀과 연결부는 확대해 볼 수 있습니다.</p>
                    <p>화면을 드래그해 둘러보거나 부재를 눌러 상세 규격을 확인하세요. 확대는 두 손가락 또는 {embedded?'화면의 확대 버튼으로':'마우스 휠로'} 조작합니다.</p>
                    <p>드론은 조이스틱과 상승·하강 버튼으로 이동합니다. 발판과 계단에서는 조이스틱을 앞뒤로 움직이세요.</p>
                    <small>PC에서는 화면을 클릭한 뒤 WASD 또는 방향키로 이동하고 Q·E로 드론 높이를 조절합니다. 숫자 1~7은 위 시점 순서로 전환하고 스페이스바는 재생·정지합니다.</small>
                    <button onClick={classic}>기존 간편 보기</button></>}
                {panel==='자재'&&<MaterialPanel key={state.system+'-'+state.part} state={state} set={set}
                    items={items} update={store} snapshot={async()=>api.current?.snapshot()}/>}
                {panel==='프로젝트'&&<ProjectPanel project={project} rows={ordered} select={value=>{
                    select(value);
                    const system=ordered.find(p=>p.id===value)?.system;
                    if(system){set({system,direct:manual?0:undefined,part:0,lid:false,xray:false,progress:work?0:4});clock(work?0:4);}
                }} type={state.type} change={changeType}/>}
                {panel==='설정'&&<>
                    <label>그래픽 품질<select value={state.quality} onChange={e=>set({quality:+e.target.value})}>
                        {qualities.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
                    <label>관람 속도<select value={speed} onChange={e=>rate(+e.target.value)}>
                        {[.5,.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}배</option>)}</select></label>
                    <button onClick={()=>{show(null);if(work)scrub(0,true);else seek(0,true);}}>처음부터 자동 관람</button>
                    <button onClick={classic}>기존 간편 보기</button>
                    <p>장면은 설명용 예시입니다. 실제 구조 검토나 시공 절차에 사용할 수 없습니다.</p>
                </>}
            </aside>}
        </div>
        {!hidden&&<footer>
            {manual&&work?<div className="cyf-caption" aria-live="polite">
                <strong>{finished?direction+' 완료':stepText}</strong>
                <span>{notice||(finished?'모든 단계가 끝났습니다.':prompt)}</span>
            </div>:work?<div className="cyf-caption" aria-live="polite"><strong>{direction} · {work.phase}</strong>
                <span>{work.detail}</span></div>:<div className="cyf-caption"><strong>{activePhase?two(phase+1)+'　'+story[phase][0]:modes[state.view]}</strong>
                <span>{activePhase?story[phase][1]:state.view==='현장소장'?'주요 시공 부위를 선택해 가까이 살펴보세요.':cruise?'드래그로 둘러보기 · 조이스틱 또는 WASD로 이동':'부재를 선택해 결합부와 카탈로그 규격을 확인하세요.'}</span></div>}
            {manual&&work?<progress className="cyf-fit-progress" aria-label="직접 조작 진행도"
                max={work.steps.length} value={finished?current:work.index+(hint?hint.cursor/hint.count:0)}/>:work?<input aria-label="설치·해체 진행도" type="range" min={0} max={work.steps.length} step=".001" value={current}
                onChange={e=>scrub(+e.target.value)}/>:walking(state.view)?<input aria-label="발판·계단 이동" type="range" min={0} max={1} step=".001" value={travel}
                onChange={e=>{step(+e.target.value);api.current?.nav.walk(+e.target.value);}}/>:
                <input aria-label="공정 위치" type="range" min={0} max={story.length-.001} step=".001" value={current} onChange={e=>seek(+e.target.value)}/>}
            <div className="cyf-controls">
                <div className="cyf-play">
                    {work?<><button aria-label="이전 단계" disabled={work.index===0} onClick={()=>jump(work.index-1)}><ChevronLeft/></button>
                    <button aria-label={state.playing?'공정 정지':'자동 재생'} onClick={start}>
                        {state.playing?<Pause/>:<Play/>}<span>{state.playing?'정지':'자동 재생'}</span>
                    </button>
                    <button aria-label="다음 단계" disabled={work.index===work.steps.length-1} onClick={()=>jump(work.index+1)}><ChevronRight/></button>
                    <select aria-label="단계 선택" value={work.index} onChange={e=>jump(+e.target.value)}>
                        {work.steps.map(([id,n],i)=><option key={id} value={i}>{two(i+1)} · {n}</option>)}</select></>:<>
                    <button aria-label="이전 공정" onClick={()=>seek(((phase+story.length-1)%story.length)+.93)}><ChevronLeft/></button>
                    <button className="cyf-accent" aria-label={controlText} onClick={start}>{state.playing?<Pause/>:<Play/>}<span>{controlText}</span></button>
                    <button aria-label="다음 공정" onClick={()=>seek((phase+1)%story.length+.93)}><ChevronRight/></button>
                    <select aria-label="공정 선택" value={phase} onChange={e=>seek(+e.target.value+.92)}>
                        {story.map(([n],i)=><option key={n} value={i}>{two(i+1)} · {n}</option>)}</select></>}
                </div>
                <div className="cyf-views">{modeButtons(['단면','발판','계단'])}</div>
                <div className="cyf-tools">
                    {work?<button onClick={()=>view('전체')}>현장</button>:<button onClick={()=>enter(state.system)}>설치 체험</button>}
                    {toolbarPanels.map(p=><button key={p} aria-label={p} aria-pressed={p===panel} onClick={()=>open(p)}>
                    {p==='설정'?<Settings2/>:p}</button>)}</div>
            </div>
            <small>{manual?'빈 곳 드래그로 회전 · ':work?'부재 터치로 진행 · ':''}관람용 예시 · 시공 기준 별도 확인</small>
        </footer>}
    </div>;
}
