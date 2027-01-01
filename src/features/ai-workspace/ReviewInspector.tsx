import React,{useEffect,useRef} from 'react';
import type {Review} from './benchRequest';

type Item=NonNullable<Review['plan']['inspector']>;
export function ReviewInspector({item,recheck}:{item:Item;recheck:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog)return;
    dialog.showModal();
    return ()=>dialog.close();
  },[item.id]);
  return <>
    <button type="button" onClick={recheck}>{item.title}에서 {item.id} 다시 열기</button>
    <dialog ref={ref} aria-label={item.title} className="cy-lab-inspect">
      <header><strong>{item.title}</strong><button type="button" onClick={()=>ref.current?.close()}>검토 마치기</button></header>
      <p>가상 원본 · {item.id} · 읽기 전용</p>
      <dl>{item.facts.map(([key,v])=><div key={key}><dt>{key}</dt><dd>{typeof v==='number'?v.toLocaleString('ko-KR'):v}</dd></div>)}</dl>
      <p>근거 확인 전용입니다. 다시 열 때 원본과 조회 권한을 재확인합니다.</p>
    </dialog>
  </>;
}
