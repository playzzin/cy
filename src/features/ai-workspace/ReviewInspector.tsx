import React,{useEffect,useRef} from 'react';
import type {Review} from './benchRequest';

type Item=NonNullable<Review['plan']['inspector']>;
export function ReviewInspector({item}:{item:Item}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog)return;
    dialog.showModal();
    return ()=>dialog.close();
  },[item.id]);
  return <>
    <button type="button" onClick={()=>ref.current?.showModal()}>{item.title}에서 {item.id} 다시 열기</button>
    <dialog ref={ref} aria-label={item.title} className="cy-lab-inspect">
      <header><strong>{item.title}</strong><button type="button" onClick={()=>ref.current?.close()}>검토 마치기</button></header>
      <p>가상 원본 · {item.id} · 읽기 전용</p>
      <dl>{item.facts.map(([key,v])=><div key={key}><dt>{key}</dt><dd>{typeof v==='number'?v.toLocaleString('ko-KR'):v}</dd></div>)}</dl>
      <p>원본 대조 전용입니다. 승인이나 계좌 변경은 실행되지 않습니다.</p>
    </dialog>
  </>;
}
