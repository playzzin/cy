import type {Delivery,Run} from './agentDelivery';

export type LocalResult={state:'verified'|'mismatch'|'cancelled'|'unknown';message:string};
type Writer={write:(data:Blob)=>Promise<void>;close:()=>Promise<void>;abort:()=>Promise<void>};
export type Destination={name:string;getFile:()=>Promise<File>;createWritable:()=>Promise<Writer>};
type Picker=(options:{suggestedName:string;excludeAcceptAllOption:boolean;types:{description:string;accept:Record<string,string[]>}[]})=>Promise<Destination>;

const picker=()=>(window as Window&{showSaveFilePicker?:Picker}).showSaveFilePicker;
export const canSaveHere=()=>window.isSecureContext&&typeof picker()==='function';
const cancelled=():LocalResult=>({state:'cancelled',message:'파일 선택을 취소했습니다.'});
const unknown=(message:string):LocalResult=>({state:'unknown',message});
const mismatch=():LocalResult=>({state:'mismatch',message:'선택한 파일이 결과와 다릅니다. 해당 결과 파일을 다시 선택하세요.'});

// Compare locally. No file name, handle, path, content, or digest is sent to the server.
export async function verifyLocal(file:Delivery,chosen:File,run:Run):Promise<LocalResult>{
  run.check();
  if(!chosen.name.toLowerCase().endsWith('.'+file.format)||!file.blob.size||chosen.size!==file.blob.size)return mismatch();
  const chunk=256*1024;
  for(let i=0;i<chosen.size;i+=chunk){
    const [left,right]=await Promise.all([file.blob,chosen].map(v=>v.slice(i,i+chunk).arrayBuffer()));
    run.check();
    const b=new Uint8Array(right);
    if(left.byteLength!==b.byteLength||new Uint8Array(left).some((value,index)=>value!==b[index]))return mismatch();
  }
  return {state:'verified',message:'기기 파일 확인 완료 · '+chosen.size.toLocaleString('ko-KR')+'바이트 일치'};
}

// The picker must run in the original user gesture. Recheck the authorized source *after*
// selection. Do not commit the writable stream on cancellation or partial writes.
export async function saveLocal(file:Delivery,run:Run,refresh:()=>Promise<void>,choose=picker()):Promise<LocalResult>{
  if(!choose)return unknown('이 브라우저에서는 받기 후 저장 파일 확인을 이용하세요.');
  const mime=file.format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  let handle:Destination;
  run.check();
  try{
    handle=await choose.call(window,{suggestedName:file.name.replace(/[\\/:*?"<>|]/g,'_'),
      types:[{description:file.format.toUpperCase(),accept:{[mime]:['.'+file.format]}}],excludeAcceptAllOption:true});
  }catch(e){
    return (e as Error)?.name==='AbortError'?cancelled():unknown('저장 창을 열지 못했습니다. 받기 후 저장 파일 확인을 이용하세요.');
  }
  run.check();
  if(!handle.name.toLowerCase().endsWith('.'+file.format))return unknown('파일 확장자가 달라 쓰기를 중단했습니다.');
  let writer:Writer|undefined;
  let closing=false;
  // Never swallow a scope error. The caller must clear the stale result.
  await refresh();
  run.check();
  try{
    writer=await handle.createWritable();
    run.check();
    await writer.write(file.blob);
    run.check();
    closing=true;
    await writer.close();
    run.check();
    return await verifyLocal(file,await handle.getFile(),run);
  }catch{
    if(writer&&!closing)await writer.abort().catch(()=>undefined);
    run.check();
    return unknown(closing?'저장 결과를 다시 읽지 못했습니다. 저장 파일 확인으로 대조하세요.':'파일을 쓰지 못했습니다. 대상 폴더 권한을 확인하세요.');
  }
}
