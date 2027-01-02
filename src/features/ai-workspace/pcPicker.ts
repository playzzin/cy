import {createRun} from './agentDelivery';
import {Destination,verifyLocal} from './localDelivery';
import {LocalFile,readVerified} from './pcModel';

// Keep unrelated paths and handles in this component only. No directory upload,
// recursive indexing, file content reads or automatic permission requests.
type Entry={name:string;kind:'file'|'directory'};
export type PCFolder={name:string;values():AsyncIterable<Entry>};
type Pickers={
  showDirectoryPicker?:(options:{mode:'read'})=>Promise<PCFolder>;
  showSaveFilePicker?:(options:object)=>Promise<Destination>;
};
const pickers=()=>window as Window&Pickers;
export const canChooseFolder=()=>typeof pickers().showDirectoryPicker==='function';
export const canSaveCopy=()=>typeof pickers().showSaveFilePicker==='function';
export async function chooseFolder(){
  const handle=await pickers().showDirectoryPicker!({mode:'read'});
  const entries:Entry[]=[];
  let count=0;
  for await(const entry of handle.values()){
    if(++count>500)break;
    if(entry.kind==='directory'||/\.(xlsx|pdf)$/i.test(entry.name))
      entries.push({kind:entry.kind,name:entry.name});
  }
  return {handle,entries:entries.sort((a,b)=>a.name.localeCompare(b.name,'ko')),limited:count>500};
}

export async function saveCopy(file:LocalFile,startIn:PCFolder|undefined,active:()=>boolean){
  const mime=file.format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const dst=await pickers().showSaveFilePicker!({suggestedName:file.name,...(startIn?{startIn}:{}),
    types:[{description:file.format.toUpperCase(),accept:{[mime]:['.'+file.format]}}],excludeAcceptAllOption:true});
  if(!active()||!dst.name.toLowerCase().endsWith('.'+file.format))throw Error('선택한 위치나 확장자를 확인하세요.');
  const blob=await readVerified(file);
  if((await dst.getFile()).size)throw Error('기존 파일을 덮어쓰지 않았습니다. 새 이름으로 저장하세요.');
  if(!active())throw Error('화면이 바뀌어 사본 저장을 취소했습니다.');
  const writer=await dst.createWritable();
  try{
    await writer.write(blob);
    if(!active())throw Error('작업이 중단됐습니다.');
    await writer.close();
  }catch(e){await writer.abort().catch(()=>undefined);throw e;}
  return verifyLocal({blob,format:file.format,name:file.name,note:''},await dst.getFile(),createRun());
}
