import React,{useEffect,useRef,useState} from 'react';
import {CheckResult,clearReview,readHandoff,requestReview,ReviewKind,reviewNames} from './reviews';
import './agentReviews.css';

export type MessageInput={recipient:string;body:string;title:string};
type Props={kind:ReviewKind;apply?:(input:MessageInput)=>boolean};
export default function AgentReviewNotice(props:Props){
  const id=new URLSearchParams(window.location.search).get('agentReview');
  return id?<ReviewCard {...props} id={id} key={id}/>:null;
}
function ReviewCard({id,kind,apply}:Props&{id:string}){
  const applyRef=useRef(apply);
  const mounted=useRef(false);
  // A recipient or draft can change while the server rechecks access.
  applyRef.current=apply;
  const [result,setResult]=useState<CheckResult>();
  const [busy,setBusy]=useState(false);
  const [applied,setApplied]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    mounted.current=true;
    const current=readHandoff(kind,id);
    if(!current){setError('이 화면의 검토가 만료됐습니다. 도우미에서 다시 확인해 주세요.');return;}
    const timer=setTimeout(()=>{if(live){setResult(undefined);setError('검토 시간이 지났습니다. 도우미에서 다시 확인해 주세요.');}},current.expires-Date.now());
    requestReview<CheckResult>(kind,'verify',current.data,current.proof).then(r=>{if(live&&readHandoff(kind,id))setResult(r);})
      .catch(()=>{if(live)setError('대상 또는 권한이 바뀌었습니다. 도우미에서 다시 점검해 주세요.');});
    return ()=>{mounted.current=false;live=false;clearTimeout(timer);};
  },[kind,id]);
  const accept=async()=>{
    const current=readHandoff(kind,id);
    if(!current||!apply||busy||applied)return;
    setError('');setBusy(true);
    try{
      await requestReview(kind,'verify',current.data,current.proof);
      if(!mounted.current)return;
      const {recipient,title,body}=current.data;
      if(!readHandoff(kind,id)||!applyRef.current?.({recipient,title,body})){
        setError('수신자 목록과 작성 중인 내용이 없는지 확인하세요. 기존 문안은 덮어쓰지 않습니다.');return;
      }
      clearReview();setApplied(true);
    }catch{if(!mounted.current)return;setResult(undefined);setError('수신자 또는 권한이 변경되었습니다. 다시 검토해 주세요.');}
    finally{if(mounted.current)setBusy(false);}
  };
  return <aside className="cy-review-notice" aria-label="AI 사전 점검">
    <strong>{reviewNames[kind]} · {applied?'초안 적용, 미발송':result?'다시 확인됨':'내용 확인'}</strong>
    {error&&<p role="alert">{error}</p>}
    {result&&<><p>{result.title} · {result.metrics.map(m=>m.join(' ')).join(' / ')}</p>
      {kind==='messageDraft'&&!applied&&<button type="button" disabled={busy} onClick={()=>void accept()}>검토한 수신자와 초안 가져오기</button>}
      <p>{result.note}</p></>}
    <a href={'/reports/ai-workspace?review='+kind}>도우미로 돌아가기</a>
  </aside>;
}
