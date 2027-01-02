import {check,invalid} from '../menuReports/table';

export const latest='https://api.github.com/repos/nodejs/node/releases/latest';
// No URL from the user or model, no cookies, tokens, query parameters or ERP input.
export async function publicRelease(target:unknown,consent:unknown,get:typeof fetch=fetch){
  if(target!=='node-release'||consent!==true)return invalid('조회처와 공개 정보 조회에 먼저 동의해 주세요.');
  const res=await get(latest,{method:'GET',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000),
    headers:{Accept:'application/vnd.github+json','User-Agent':'CY-ERP-demo'}});
  check(res.ok&&res.headers.get('content-type')?.includes('application/json'),'공식 API 응답을 확인할 수 없습니다.');
  const reader=res.body?.getReader();
  check(reader);
  let body='',length=0;
  const decoder=new TextDecoder();
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.length;
      check(length<=512000);
      body+=decoder.decode(value,{stream:true});
    }
  }finally{await reader.cancel();}
  const row=JSON.parse(body+decoder.decode());
  check(/^v\d+\.\d+\.\d+$/.test(row.tag_name)&&/^\d{4}-\d\d-\d\dT/.test(row.published_at)&&
    row.draft===false&&row.prerelease===false&&row.html_url==='https://github.com/nodejs/node/releases/tag/'+row.tag_name);
  return {tag:row.tag_name as string,published:row.published_at.slice(0,10) as string,source:latest};
}
