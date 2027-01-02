import React,{useEffect,useState} from 'react';
import {Check,ChevronDown,CircleAlert,Clock3,LoaderCircle,Pause,Square} from 'lucide-react';
import './executionTrace.css';

export type Outcome='done'|'attention'|'waiting'|'failed'|'stopped';
type Item={title:string;start:number;end?:number;status:Outcome|'running';note?:string};
export type Trace=readonly Item[];
// A step changes only at an actual operation boundary. The view's clock never advances a job.
// Keep short, code-defined captions only, with no question, raw response or receipt.
export function createTrace(publish:(rows:Trace)=>void,clock=()=>performance.now()){
  let closed=false;
  let rows:Trace=[];
  const settle=(status:Outcome,note?:string)=>{
    const last=rows.at(-1);
    if(closed||last?.status!=='running')return false;
    rows=[...rows.slice(0,-1),{...last,status,note,end:clock()}];
    return true;
  };
  return {
    stage(title:string,previousNote?:string){
      if(closed)return;
      settle('done',previousNote);
      rows=[...rows.slice(-19),{title,status:'running',start:clock()}];
      publish(rows);
    },
    finish(status:Outcome='done',note?:string){
      if(settle(status,note))publish(rows);
    },
    leaveReview(){
      if(closed)return;
      if(rows.at(-1)?.status==='waiting'){
        const at=clock();
        rows=[...rows.slice(-19),{title:'검토 화면 종료',status:'stopped',start:at,end:at}];
        publish(rows);
      }else if(settle('stopped','검토 화면 종료'))publish(rows);
      closed=true;
    },
    close(){closed=true;}
  };
}
export type Activity=ReturnType<typeof createTrace>;
const states={
  done:['완료',Check],attention:['확인 필요',CircleAlert],waiting:['입력 대기',Pause],
  failed:['실패',CircleAlert],stopped:['중단',Square],running:['진행 중',LoaderCircle]
} as const;
const seconds=(ms:number)=>ms<1?'1ms 미만':ms<100?Math.round(ms)+'ms':(ms/1000).toFixed(1)+'초';
export function ExecutionTrace({rows}:{rows:Trace}){
  const current=rows.at(-1);
  const active=current?.status==='running';
  const [now,tick]=useState(()=>performance.now());
  useEffect(()=>{
    if(!active)return;
    const id=window.setInterval(()=>tick(performance.now()),250);
    return ()=>window.clearInterval(id);
  },[active]);
  if(!current)return null;
  const duration=(item:Item)=>Math.max(0,(item.end??now)-item.start);
  const total=rows.reduce((ms,item)=>ms+duration(item),0);
  const [label,Icon]=states[current.status];
  return <section className="cy-activity" aria-label="실행 기록" data-state={current.status}>
    <details key={active?'active':'settled'} open={active}>
      <summary>
        <Icon size={17} aria-hidden className={active?'cy-activity-spin':''}/>
        <span role="status">
          {active?<><span className="cy-activity-title">진행 중 · {current.title}</span>
            <span className="cy-activity-count">실행 중 · {rows.length}단계</span></>:label+' · '+(current.note||current.title)}
        </span>
        <small aria-label="처리 시간"><Clock3 aria-hidden size={13}/>{seconds(total)}<span> · 실행 기록</span></small>
        <ChevronDown aria-hidden size={16}/>
      </summary>
      <ol aria-label="단계별 처리 시간">
        {rows.map((item,index)=>{
          const [status,Symbol]=states[item.status];
          return <li key={index} data-state={item.status} aria-current={item.status==='running'?'step':undefined}>
            <Symbol size={15} aria-label={status} className={item.status==='running'?'cy-activity-spin':''}/>
            <div>{item.title}{item.note&&<small>{item.note}</small>}</div>
            <time>{seconds(duration(item))}</time>
          </li>;
        })}
      </ol>
    </details>
  </section>;
}
