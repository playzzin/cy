import React, { useMemo, useState } from 'react';
import { Truck, Bus, UsersRound } from 'lucide-react';
import { collectFlows, FlowRow, coordinates, HUB } from '../flow/flowModel';
import type { OrganizationCompany, PublicOutput } from '../organizationModel';
import { useCompanyActivity, ActivityFeed } from '../companyActivity';
import { useMotionPlan } from './content';
import { useStage, StageDialog } from './Stage';
// ProjectPanel loads Day before NetworkTour, so stories.css must precede atlas.css here too.
import './stories.css';
import { Country } from './Atlas';

type Periods = PublicOutput[string];
export function dailySites(periods:Periods) {
    return Object.keys(periods).filter(day=>/^\d{4}-\d\d-\d\d$/.test(day)).sort().flatMap(day=>{
        const {regions,pending}=periods[day].all;
        return [...regions.flatMap(r=>r.list),...pending].map(s=>({day,key:s.key,name:s.name,people:s.people,work:s.work}));
    });
}

export function SiteHistory({periods}:{periods:Periods}){
    const data=useMemo(()=>dailySites(periods),[periods]);
    const sites=Array.from(new Map(data.map(row=>[row.key,row.name])));
    const [key,choose]=useState('');
    const current=sites.some(([k])=>k===key)?key:sites[0]?.[0];
    const rows=data.filter(row=>row.key===current);
    if(!rows.length) return <p>현장별 공개 출역 기록이 없습니다.</p>;
    return <div className="cy-site-history">
        <select aria-label="배치 추이 현장" value={current} onChange={e=>choose(e.target.value)}>
            {sites.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
        <Bars values={rows.slice(-14).map(r=>({label:r.day,value:r.people,detail:'명 · '+r.work+'공수'}))}/>
        <small>최근 기록일 최대 14일 · 식별 가능한 출역 인원 기준</small>
    </div>;
}

export function monthly(feed:ActivityFeed){
    const sums=new Map<string,number>();
    for(const day of feed.report?.days || []){
        const key=day.date.slice(0,7);
        sums.set(key,(sums.get(key)||0)+day.manDays);
    }
    return Array.from(sums,([label,value])=>({label,value:+value.toFixed(2),detail:'공수'})).slice(-6);
}

function Bars({values}:{values:ReturnType<typeof monthly>}) {
    const peak=Math.max(...values.map(v=>v.value),1);
    return <div className="cy-day-bars">{values.map(({label,value,detail})=><div key={label}>
        <span>{label}</span><i><b style={{width:value/peak*100+'%'}}/></i><strong>{value.toLocaleString('ko-KR')}{detail}</strong>
    </div>)}</div>;
}

export function LiveTotals({feed}:{feed:ActivityFeed}) {
    const last=feed.report?.days.slice(-1)[0];
    if(!last) return <p>{feed.state==='loading'?'공개 집계 확인 중':feed.report?'공개 출역 기록이 없습니다.':'집계 연결을 확인해 주세요.'}</p>;
    return <div><small>{feed.state==='current'?'청연 전체 공개 집계':'마지막 수신 자료'} · 최근 기록 {last.date}</small>
        <div className="cy-live-strip"><b>{last.sites} 현장</b><b>{last.workers} 명</b><b>{last.manDays.toLocaleString('ko-KR')} 공수</b></div>
        <Bars values={monthly(feed)}/>
        <small>공개 일보의 월별 공수 합계 · {feed.report?.days[0]?.date} ~ {feed.report?.through}</small>
    </div>;
}

export function FreightMap({workers,sites,active,heat=false}:{workers:FlowRow[];sites:FlowRow[];active:boolean;heat?:boolean}){
    const hub=coordinates[HUB];
    const peak=Math.max(1,...workers.map(w=>w.count));
    return <div className="cy-freight">
        <Country>
            {workers.map(row=>{
                const xy=coordinates[row.area];
                return xy && <circle key={row.area} cx={xy[0]} cy={xy[1]} r={(heat?39:22)*Math.sqrt(row.count/peak)+6}
                    fill="#008e83" opacity={.24+.55*row.count/peak}><title>{row.area} {row.count}명</title></circle>;
            })}
            {!heat && workers.filter(row=>coordinates[row.area] && row.area!==HUB).slice(0,4).map(({area},i)=>{
                const path='M'+coordinates[area].join(' ')+' Q-160 -250 '+hub.join(' ');
                return <g key={'in-'+area}>
                    <path d={path} fill="none" stroke="#007761" strokeWidth={2.2}/>
                    {active && <g><animateMotion path={path} dur="6s" begin={-1.4*i+'s'} repeatCount="indefinite"/>
                        <circle r="16" fill="#007761"/><UsersRound x={-11} y={-11} width={22} height={22} color="white"/>
                    </g>}
                </g>;
            })}
            {!heat && sites.filter(row=>coordinates[row.area] && row.area!==HUB).slice(0,10).map(({area},i)=>{
                const [x,y]=coordinates[area];
                const path='M'+hub.join(' ')+' Q'+(x*.6+hub[0]*.4+64)+' '+(y*.5+hub[1]*.5-32)+' '+x+' '+y;
                return <g key={area}>
                    <path d={path} fill="none" stroke="#266b89" strokeWidth="2" strokeDasharray="6 4"/>
                    <circle cx={x} cy={y} r="7" fill="#e57323"/>
                    {[Bus,Truck].map((Vehicle,k)=><g key={k} transform={active?undefined:'translate('+[x+18*k,y].join(' ')+')'}>
                        {active && <animateMotion path={path} dur="7s" begin={-(i*.68+k*3.5)+'s'} repeatCount="indefinite"/>}
                        <circle r="19" fill={k?'#b45312':'#07588b'}/>
                        <Vehicle x={-13} y={-13} width={26} height={26} color="white"/>
                    </g>)}
                </g>;
            })}
            <circle cx={hub[0]} cy={hub[1]} r="8" fill="#103451" stroke="white" strokeWidth={3}/>
        </Country>
        <div className="cy-route-key"><UsersRound/> 협력사 지원 예시 → 안산<br/><Bus/> 인력 <Truck/> 자재 → 현장</div>
    </div>;
}

const tabs=['동시 운행','지역 인력','현장 배치','월별 출역'];
function ControlRoom({company,updated}:{company:OrganizationCompany;updated?:Date|null}){
    const plan=useMotionPlan('organization');
    const stage=useStage(4,9000/plan.speed,0,plan.auto);
    const feed=useCompanyActivity();
    const people=useMemo(()=>collectFlows(company,'','workers','all').rows,[company]);
    const sites=useMemo(()=>collectFlows(company,'','delivery','all',undefined,false).rows,[company]);
    const output=company.published?.output[''];
    return <div className="cy-room" ref={stage.ref}>
        <header><span className="cy-stage-kicker">CHEONGYEON · NETWORK</span><h2>전국 네트워크</h2></header>
        <div className="cy-room-body">
            <FreightMap workers={people} sites={sites} active={stage.running} heat={stage.index===1}/>
            <div className="cy-room-data" key={stage.index}>
                <h3>{tabs[stage.index]}</h3>
                {stage.index===0 && <><p>안산과 현장을 잇는 배차 예시</p>
                    <div className="cy-live-strip"><b>{people.length} 인력 지역</b><b>{sites.length} 현장 지역</b></div>
                    <p>협력사 지원과 차량 이동은 연출입니다. 지도에 표시할 수 있는 지역 중 최대 10곳의 경로를 보여줍니다.</p></>}
                {stage.index===1 && <><p>등록 지역 기준 · 원의 크기와 농도는 지역별 인원입니다.</p>
                    <Bars values={people.slice(0,12).map(r=>({label:r.area,value:r.count,detail:'명'}))}/></>}
                {stage.index===2 && (output?<SiteHistory periods={output}/>:<p>해당 회사의 출역 지도에서 월을 선택하면 현장별 배치 기록을 볼 수 있습니다.</p>)}
                {stage.index===3 && <LiveTotals feed={feed}/>}
                {updated && <small>네트워크 자료 기준 {updated.toLocaleString('ko-KR')}</small>}
            </div>
        </div>
        <div className="cy-row">{tabs.map((tab,i)=><button key={tab} aria-pressed={i===stage.index} onClick={()=>stage.select(i)}>{tab}</button>)}
            <button onClick={()=>stage.toggle(!stage.playing)}>{stage.playing?'관제 정지':'관제 재생'}</button></div>
    </div>;
}

export function NetworkTour(props:React.ComponentProps<typeof ControlRoom>){
    const [open,set]=useState(false);
    return <div className="cy-room-launch"><button type="button" className="cy-action" onClick={()=>set(true)}>통합 관제 전체화면</button>
        {open && <StageDialog title="통합 관제" immersive close={()=>set(false)}><ControlRoom {...props}/></StageDialog>}</div>;
}
