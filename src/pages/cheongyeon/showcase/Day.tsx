import React from 'react';
import { ArrowRight, CheckCheck, Pause, Play } from 'lucide-react';
import { useMotionPlan } from './content';
import { useStage } from './Stage';
import DispatchMap from '../components/DispatchMap';
import { forms } from '../components/DocumentWorkflow';
import { Construction } from '../materials/SiteTour';
import './stories.css';

export const dayScenes=[
    ['05:00','협력사와 인력 구성','필요 인원을 확인하고 협력사 지원 인력을 연결합니다.'],
    ['06:00','안산에서 현장으로','배차를 마친 팀이 각 현장으로 출발합니다.'],
    ['07:00','도착과 출역 확인','현장 앱에서 오늘 함께할 인원을 확인합니다.'],
    ['08:00','자재 반입과 조립','현장으로 자재를 옮기고 골조 안팎에 가설 구조를 조립합니다.'],
    ['17:00','하루를 기록하는 일보','팀장이 현장별 출역과 작업 내용을 정리합니다.'],
    ['18:00','본사에서 집계와 정산','웹에서 공수를 집계하고 청구 내역을 확인합니다.'],
    ['월말','거래처와 근로자에게','거래명세서와 세금계산서, 급여명세서를 전달합니다.'],
];

export function Records({step}:{step:number}){
    return <div className="cy-records">
        <div><small>현장 앱</small><b>출역 확인</b>{['A 현장','B 현장','C 현장'].map(label=>
            <span key={label}>{label} <CheckCheck size={18}/></span>)}</div>
        <ArrowRight size={26}/>
        <div><small>본사 ERP</small><b>{step===4?'작업 기록':step===5?'공수 집계':'서류 전달'}</b>
            {step===5 && <div className="cy-ledger-chart">{[45,65,55,90,70,100].map(h=><i key={h} style={{height:h+'%'}}/>)}</div>}
            {(step===4?[0,3,4]:step===5?[4]:[2,5,7]).map(i=><span key={i}>{forms[i].title}<ArrowRight size={14}/>{forms[i].to}</span>)}
        </div>
    </div>;
}

export function WorkDay({suspended=false}:{suspended?:boolean}){
    const plan=useMotionPlan('home');
    const stage=useStage(dayScenes.length,6000/plan.speed,0,plan.auto,suspended);
    const [time,title,description]=dayScenes[stage.index];
    return <div className="cy-stage cy-day" ref={stage.ref} data-running={stage.running}>
        <div><span className="cy-stage-kicker">A DAY AT CHEONGYEON</span>
            <h2>청연의 하루</h2><small>업무 흐름을 보여주는 시간·배차 예시</small>
            <article key={time}><strong>{time}</strong><h3>{title}</h3><p>{description}</p></article>
        </div>
        <div className="cy-day-art" key={time}>
            {stage.index<3?<DispatchMap stage={[1,3,4][stage.index]}/>:
                stage.index===3?<Arrival running={stage.running}/>:<Records step={stage.index}/>}
        </div>
        <div className="cy-row">{dayScenes.map(([t],i)=><button key={t} onClick={()=>stage.select(i)} aria-pressed={i===stage.index}>{t}</button>)}
            <button aria-label={stage.playing?'하루 정지':'하루 재생'} onClick={()=>stage.toggle(!stage.playing)}>{stage.playing?<Pause size={18}/>:<Play size={18}/>}</button>
        </div>
    </div>;
}

function Arrival({running}:{running:boolean}){
    const [arrived,set]=React.useState(false);
    React.useEffect(()=>{
        if(!running) return;
        const timer=setTimeout(()=>set(true),2250);
        return ()=>clearTimeout(timer);
    },[running]);
    return <Construction pose={{page:9,view:'전체',travel:0,phase:arrived||!running?1:0,running}}/>;
}
