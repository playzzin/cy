import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Repeat } from 'lucide-react';
import { StageDialog } from './Stage';
import { useSceneClock } from '../useSceneClock';
import { usePhotoSwipe } from '../usePhotoSwipe';
import { ActivityFeed } from '../companyActivity';
import { collectFlows } from '../flow/flowModel';
import { defaultCompany, OrganizationCompany } from '../organizationModel';
import CompanyHeroMark from '../components/CompanyHeroMark';
import { Network } from '../BrandScenes';
import { MapGround } from './MapGround';
import { useBrands } from '../CeoBrands';
import { ProjectPicture } from '../ProjectPicture';
import { useProjects } from './content';
import { photoPath } from '../historyProjectData';
import { Construction } from '../materials/SiteTour';
import { FreightMap, LiveTotals } from './NetworkTour';
import { Records } from './Day';
import './presentation.css';

export const reel=[
    ['청연이엔지',15],['전국으로 이어지는 시공실적',20],['신용 · 안전 · 기술',15],['가설 구조를 세우다',25],
    ['안산에서 전국으로',20],['현장은 앱에서, 본사는 웹에서',25],['현장 운영과 대표 프로젝트',20],
] as const;

function Movie({url,running}:{url:string;running:boolean}){
    const ref=useRef<HTMLIFrameElement>(null);
    const src=new URL(url);
    src.searchParams.set('enablejsapi','1');
    const sync=React.useCallback(()=>ref.current?.contentWindow?.postMessage(JSON.stringify({
        event:'command',func:running?'playVideo':'pauseVideo',args:[]
    }),'https://www.youtube.com'),[running]);
    useEffect(()=>{sync();},[sync]);
    return <><CompanyHeroMark/><div className="cy-reel-movie"><img alt="" src={'https://i.ytimg.com/vi/'+src.pathname.split('/').pop()+'/hqdefault.jpg'}/><iframe title="청연 소개 영상" ref={ref} src={src.href}
        onLoad={e=>{e.currentTarget.style.opacity='1';sync();}} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin"/></div></>;
}

function Routes({running}:{running:boolean}){
    const [data,set]=useState<OrganizationCompany>();
    const [failed,error]=useState(false);
    useEffect(()=>{
        const controller=new AbortController();
        void import('../PublicOrganization').then(m=>m.readOrganization(controller.signal)).then(d=>{
            if(!controller.signal.aborted) set(d.groups.find(g=>g.id===defaultCompany(d.groups)) || d.groups[0]);
        }).catch(()=>{if(!controller.signal.aborted)error(true);});
        return ()=>controller.abort();
    },[]);
    if(!data) return <p>{failed?'네트워크 자료를 불러오지 못했습니다.':'네트워크 자료 확인 중'}</p>;
    return <><FreightMap workers={collectFlows(data,'','workers','all').rows} sites={collectFlows(data,'','delivery','all',undefined,false).rows} active={running}/>
        <div><h3>인력과 가설자재</h3><p>협력사 지원과 현장 납품을 하나의 네트워크로 연결합니다.</p><small>공개 지역 자료 · 운행 경로는 예시</small></div></>;
}

type Props={url:string;feed:ActivityFeed;close:()=>void};
function Player({url,feed}:Props) {
    const [index,set]=useState(0);
    const [play,toggle]=useState(true);
    const [loop,repeat]=useState(true);
    const [visible,show]=useState(!document.hidden);
    const running=play && visible;
    const [title,seconds]=reel[index];
    const advance=(n:number)=>set(i=>(i+n+reel.length)%reel.length);
    const swipe=usePhotoSwipe<HTMLDivElement>(n=>{if(index!==3) advance(n);});
    useEffect(()=>{
        const change=()=>show(!document.hidden);
        document.addEventListener('visibilitychange',change);
        return ()=>document.removeEventListener('visibilitychange',change);
    },[]);
    const cues=useMemo(()=>Array.from({length:seconds},(_,i)=>(i+1)*1000),[seconds]);
    const {step}=useSceneClock(String(index),running,cues,()=>{
        if(!loop && index===reel.length-1){toggle(false);set(0);}
        else advance(1);
    });
    const brands=useBrands();
    const {projects:historyProjects,featured}=useProjects();
    const row=index===1?historyProjects[Math.round(step*(historyProjects.length-1)/(seconds-1))]:featured[Math.floor(step/5)%featured.length];
    const brand=brands[Math.floor(step/3)%brands.length];
    const phase=step<4?0:step<10?1:step<21?2:3;
    return <div className="cy-reel" data-running={running} tabIndex={-1} onKeyDown={e=>{
        if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();advance(e.key==='ArrowRight'?1:-1);}
    }}>
        <header><span className="cy-stage-kicker">CHEONGYEON ENG　/　0{index+1} — 07</span><h2>{title}</h2></header>
        <div className="cy-reel-scene" data-scene={index} {...swipe}>
            {index===0 && <Movie url={url} running={running}/>}
            {(index===1||index===6) && <figure key={row.id}>
                <ProjectPicture src={row.photos[0] && photoPath(row.photos[0])} alt={row.name}/>
                <figcaption>{row.startYear}　{row.name}</figcaption></figure>}
            {index===1 && <div><strong>{row.startYear}</strong><h3>{row.contractor}</h3><p>{row.scale}</p>
                <small>연도별 누적 {historyProjects.filter(p=>p.startYear<=row.startYear).length}개 현장</small></div>}
            {index===2 && <><div><p>“약속한 일정과 품질을 끝까지 지키겠습니다.”</p><small>청연이엔지 대표이사 인사말 중</small>
                <h3>{brand.name} · {brand.role}</h3><p>{brand.lead}</p></div>
                <div className="cy-reel-brand" key={brand.name}><img src={brand.logo} alt={brand.name}/>
                    <svg viewBox="0 0 420 300" fill="none" strokeLinecap="round" strokeLinejoin="round">{brand.Scene===Network?<Network ground={<g opacity=".35"><MapGround/></g>}/>:<brand.Scene/>}</svg></div></>}
            {index===3 && <><Construction pose={{page:9,view:step>=11&&step<16?'단면':step>=16&&step<20?'계단':'전체',travel:(step%4)/4,phase,running}}/>
                <div><h3>{['자재 반입','비계와 동바리 조립',step<16?'건물 안쪽의 동바리':'워킹타워와 발판','가설 구조 해체'][phase]}</h3>
                    <p>시스템비계 · 시스템동바리</p><small>공정 연출용 개념도</small></div></>}
            {index===4 && <Routes running={running}/>}
            {index===5 && <><Records step={4+Math.floor(step/9)}/><div><h3>현장 기록부터 정산까지</h3><p>출역과 작업 내역을 모아 건설사, 임대사, 근로자에게 필요한 서류를 전달합니다.</p><small>서류 처리 예시</small></div></>}
            {index===6 && <LiveTotals feed={feed}/>}
        </div>
        <footer>
            <div>{reel.map(([name],i)=><button key={name} aria-label={name+' 장면'} aria-pressed={i===index} onClick={()=>set(i)}>
                <i style={{width:(i===index?100*(step+1)/seconds:i<index?100:0)+'%'}}/></button>)}</div>
            <div className="cy-row"><button aria-label="이전 장면" onClick={()=>advance(-1)}><ChevronLeft/></button>
                <button aria-label={play?'발표 일시정지':'발표 재생'} onClick={()=>toggle(!play)}>{play?<Pause/>:<Play/>}</button>
                <button aria-label="다음 장면" onClick={()=>advance(1)}><ChevronRight/></button>
                <button aria-label="자동 반복" aria-pressed={loop} onClick={()=>repeat(!loop)}><Repeat/></button>
                <small>{step} / {seconds}초</small>
            </div>
        </footer>
    </div>;
}
export default function Presentation(props:Props){
    return <StageDialog title="회사소개 자동 재생" immersive close={props.close}><Player {...props}/></StageDialog>;
}
