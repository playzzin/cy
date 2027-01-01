import React from 'react';
import {Check,FileText,Mail,MessageCircle,ShieldCheck} from 'lucide-react';
import {channelName,Dispatch,Review} from './pcModel';

export function Envelope({view}:{view:Dispatch}){
  const email=view.channel==='email';
  return <article className="pc-envelope">
    <strong>{email?<Mail size={16}/>:<MessageCircle size={16}/>} {channelName(view.channel)} · {view.recipient}</strong>
    {email&&<div>{view.subject}</div>}
    <p>{view.message}</p>
    {email?view.attachments.map(n=><small key={n}><FileText size={13}/> {n}</small>):
      <small>요약과 cyerp.co.kr ERP 열기 링크 · 첨부 없음</small>}
  </article>;
}

export function PCReview({review:r,busy,confirm,cancel}:{review:Review;busy:boolean;confirm:()=>void;cancel:()=>void}){
  const send=r.kind==='send';
  const [checked,toggle]=React.useState(false);
  const title=send?'발송 전 확인':r.kind==='report'?'저장 전 확인':r.title+' 확인';
  return <section aria-label="PC 작업 검토" className="pc-review">
    <div className="pc-heading"><h3><ShieldCheck size={19}/>{title}</h3><small>{r.model?'Gemini 계획':'직접 선택'} · 3분 이내</small></div>
    {r.detail&&<p>{r.detail}</p>}
    {r.files.map(f=><div className="pc-source" key={f.id}>{f.folder} / {f.name}</div>)}
    {r.destination&&<p><b>{r.destination}</b> {r.folderNew?'· 폴더 새로 생성':'폴더'}</p>}
    {r.names.map(n=><div className="pc-source" key={n}><FileText size={15}/>{n}</div>)}
    {!send&&!!r.targets.length&&<p>저장 후 {r.targets.map(channelName).join('·')} 문구와 수신자를 별도로 검토합니다.</p>}
    {!send&&r.viewer&&r.kind==='report'&&<p>저장 후 프로그램 열기를 한 번 더 확인합니다.</p>}
    {r.views.map(v=><Envelope key={v.channel} view={v}/>)}
    {send&&<label className="pc-consent"><input type="checkbox" disabled={busy} checked={checked} onChange={e=>toggle(e.target.checked)}/>
      수신자·문구·첨부를 확인했습니다.</label>}
    <div className="pc-buttons">
      <button type="button" onClick={cancel} disabled={busy}>취소</button>
      <button type="button" className="pc-primary" onClick={confirm} disabled={busy||(send&&!checked)}>
        <Check size={16}/>{send?'승인하고 가상 발송':r.kind==='report'?'승인하고 저장':r.kind==='open'?(r.viewer==='verify'?'승인하고 대조':'승인하고 열기'):'승인하고 적용'}
      </button>
    </div>
  </section>;
}
