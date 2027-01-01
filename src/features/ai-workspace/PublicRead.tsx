import React,{useState} from 'react';
import {hubRequest} from './workHubModel';

type Release={tag:string;published:string;source:string};
export function PublicRead({open=false,disabled=false}:{open?:boolean;disabled?:boolean}){
  const [result,set]=useState<Release>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState(false);
  const read=async()=>{
    if(busy||document.hidden)return;
    wait(true);set(undefined);fail(false);
    try{
      const answer=await hubRequest<Release>('agentPublicRelease',{target:'node-release',confirmed:true});
      if(!document.hidden)set(answer);
    }catch{fail(true);}finally{wait(false);}
  };
  return <details className="ap-examples" open={open} onToggle={e=>{if(!e.currentTarget.open)set(undefined);}}>
    <summary>외부 공개 정보 조회</summary>
    <p>GitHub 공식 API에서 Node.js 공개 릴리스 번호와 게시일만 읽습니다. ERP 자료를 보내지 않습니다.</p>
    <button type="button" className="ap-btn" onClick={()=>void read()} disabled={disabled||busy}>{busy?'조회 중':'이번 한 번 조회 허용'}</button>
    <p role="status">{result&&<>GitHub 실시간 조회 · {result.tag} · {result.published} UTC</>}{error&&'연결 또는 권한을 확인하세요. 결과를 가져오지 못했습니다.'}</p>
  </details>;
}
