import React,{useEffect,useRef,useState} from 'react';
import {FolderSearch,Save} from 'lucide-react';
import {LocalFile} from './pcModel';
import {canChooseFolder,canSaveCopy,chooseFolder,saveCopy} from './pcPicker';

export default function PCFolderTools({file,locked}:{file?:LocalFile;locked:boolean}){
  const [folder,set]=useState<Awaited<ReturnType<typeof chooseFolder>>>();
  const [note,say]=useState('');
  const [busy,block]=useState(false);
  const [term,change]=useState('');
  const epoch=useRef(0);
  useEffect(()=>{
    epoch.current++;block(false);say('');
    return ()=>{epoch.current++;};
  },[file?.id,locked]);
  async function act(mode:'open'|'save'){
    if(busy||locked)return;
    const id=++epoch.current;
    const active=()=>epoch.current===id;
    block(true);say('');
    try{
      if(mode==='open'){
        const data=await chooseFolder();
        if(active()){set(data);change('');}
      }else if(file){
        const result=await saveCopy(file,folder?.handle,active);
        if(active())say(result.message);
      }
    }catch(e){
      if(active())say((e as Error).name==='AbortError'?'선택을 취소했습니다.':(e as Error).message||'PC의 폴더 권한을 확인하세요.');
    }finally{if(active())block(false);}
  }
  if(!canChooseFolder()&&!canSaveCopy())return null;
  const matches=folder?.entries.filter(f=>f.name.toLowerCase().includes(term.toLowerCase()));
  return <details className="pc-local">
    <summary>다른 폴더에서 찾기 · 사본 저장</summary>
    <p>직접 선택한 폴더의 문서명과 하위 폴더명만 이 창에 표시합니다. 검색한 파일은 전송할 수 없습니다.</p>
    <div className="pc-buttons">
      {canChooseFolder()&&<button type="button" disabled={locked||busy} onClick={()=>void act('open')}><FolderSearch size={16}/>폴더 선택</button>}
      {canSaveCopy()&&<button type="button" disabled={locked||busy||!file} onClick={()=>void act('save')}><Save size={16}/>선택한 실습 파일 사본 저장</button>}
      {folder&&<button type="button" onClick={()=>{set(undefined);say('');change('');}} disabled={busy}>연결 해제</button>}
    </div>
    {folder&&<><label className="pc-search">{folder.handle.name}<input type="search" placeholder="선택한 폴더에서 검색" value={term} onChange={e=>change(e.target.value)}/></label>
      <small>엑셀·PDF·폴더 {matches?.length}개 {folder.limited?'· 첫 500개 항목만 검색':''}</small>
      <ul>{matches?.map(x=><li key={x.name}>{x.kind==='directory'?'폴더 · ':''}{x.name}</li>)}</ul></>}
    {note&&<p role="status">{note}</p>}
  </details>;
}
