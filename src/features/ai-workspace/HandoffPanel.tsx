import React,{useEffect,useRef,useState} from 'react';
import {ArrowUpRight,CheckCircle2,ClipboardCheck,NotebookPen,ShieldCheck} from 'lucide-react';
import {accessible,Handoff,PlanRun} from './agentPlan';
import {explainFailure,retryRead} from './recovery';
import {hubRequest} from './workHubModel';

type Target=Handoff['items'][number]['page'];
type Receipt={verified:boolean;proof:string;records:{id:string;page:Target;existing:boolean}[]};
type Progress={id:string;state:'saving'|'confirm'|'blocked'|'verified';message:string;receipt?:Receipt};
const label=(p:Target)=>p==='todo'?'내 할 일':'개인 스마트 메모';

export function useHandoff(run?:PlanRun){
  const [status,update]=useState<Progress>();
  const lock=useRef(false);
  const active=useRef(run?.id);
  useEffect(()=>{
    active.current=run?.id;
    return ()=>{active.current=undefined;};
  },[run?.id]);
  const current=status?.id===run?.id?status:undefined;
  async function confirm(){
    if(lock.current||!run?.handoff||document.hidden||!accessible(run)||(current&&current.state!=='confirm'))return;
    const {id,turn,handoff}=run;
    const guard=()=>{
      if(active.current!==id||document.hidden||!accessible(run))throw Error('원본 메뉴 접근 상태를 다시 확인하세요.');
    };
    const report=(message:string)=>update({id,state:'saving',message});
    const request={id,turn,proof:handoff.proof};
    lock.current=true;
    try{
      if(!current){
        report('원본과 권한을 다시 대조한 뒤 승인한 항목을 함께 저장합니다.');
        try{
          await hubRequest('agentCommit',{...request,confirmed:true});
        }catch(e){
          const code=String((e as {code?:string})?.code||'').split('/').pop();
          if(['aborted','permission-denied','unauthenticated','invalid-argument','failed-precondition'].includes(code||'')){
            update({id,state:'blocked',message:explainFailure(e)});return;
          }
          // A response may be lost after the transaction. Never repeat a write.
        }
      }
      guard();
      report('각 메뉴의 원본을 다시 읽고 있습니다.');
      const receipt=await retryRead(()=>hubRequest<Receipt>('agentReceipt',request),guard,report);
      guard();
      if(!receipt.verified||receipt.proof!==request.proof||receipt.records?.length!==handoff.items.length||
        receipt.records.some((r,i)=>!r.id||r.page!==handoff.items[i].page||typeof r.existing!=='boolean'))throw Error();
      const kept=receipt.records.filter(r=>r.existing).length;
      update({id,state:'verified',receipt,message:[receipt.records.length+'건 원본 대조 완료',
        kept&&('동일한 '+kept+'건은 기존 자료 유지')].filter(Boolean).join(' · ')});
    }catch{
      if(active.current===id)update({id,state:'confirm',message:'저장 결과를 확인하지 못했습니다. 추가 저장 없이 원본만 다시 확인할 수 있습니다.'});
    }finally{lock.current=false;}
  }
  return {current,confirm,locked:current?.state==='saving'};
}

export default function HandoffPanel({draft,save,cancel}:{draft:Handoff;save:ReturnType<typeof useHandoff>;cancel:()=>void}){
  const {current,confirm,locked}=save;
  const verified=current?.state==='verified';
  return <section className="ap-transfer" aria-label="후속 업무 검토">
    <h3><ShieldCheck size={20}/>{verified?'연결 결과':'저장 전 검토'}</h3>
    <p>{verified?'아래 요약과 각 메뉴의 저장 내용을 대조했습니다.':'아래 요약을 본인 계정에만 남깁니다. 원본 명단과 파일은 첨부하지 않습니다.'}</p>
    <div className="ap-targets">{draft.items.map(({page,path},i)=>{
      const Icon=page==='todo'?ClipboardCheck:NotebookPen;
      return verified?<a className="ap-btn" href={path} target="_blank" rel="noreferrer" key={page}>
        <CheckCircle2 size={16}/>{label(page)} · {current.receipt?.records[i].existing?'기존 유지':'저장 확인'}<ArrowUpRight size={15}/></a>:
        <span key={page}><Icon size={16}/>{label(page)}</span>;
    })}</div>
    <div className="ap-copy">
      <strong>{draft.items[0].title}</strong>
      <p>{draft.items[0].detail}</p>
    </div>
    {current&&<p role={current.state==='blocked'?'alert':'status'}>{current.message}</p>}
    {!verified&&<div className="ap-decide">
      <button type="button" className="ap-btn" disabled={locked} onClick={cancel}>{current?'닫기':'저장 취소'}</button>
      {current?.state!=='blocked'&&<button type="button" className="ap-btn ap-main" disabled={locked} onClick={confirm}>
        {locked?'확인 중…':current?'저장 결과 다시 확인':draft.items.length+'건 승인하고 저장'}</button>}
    </div>}
  </section>;
}
