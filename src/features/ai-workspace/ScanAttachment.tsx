import React,{useRef,useState} from 'react';
type PracticeScan={id:string;label:string;png:string};

export async function identifyPracticePng(file:File,samples:PracticeScan[]){
  if(!file.size||file.size>512*1024)return;
  const bytes=new Uint8Array(await file.arrayBuffer());
  return samples.find(s=>{
    const reference=atob(s.png);
    return reference.length===bytes.length&&bytes.every((byte,i)=>reference.charCodeAt(i)===byte);
  });
}
type Props={samples:PracticeScan[];selected?:string;disabled:boolean;attach:(id:string)=>void};
export function ScanAttachment({samples,selected,disabled,attach}:Props){
  const [message,warn]=useState('');
  const [checking,setChecking]=useState(false);
  const control=useRef<HTMLFieldSetElement>(null);
  const blocked=useRef(disabled);
  blocked.current=disabled;
  const chosen=samples.find(item=>item.id===selected);
  const read=async(file:File)=>{
    warn('');setChecking(true);
    try{
      const match=await identifyPracticePng(file,samples);
      if(!control.current||blocked.current)return;
      if(match)attach(match.id);
      else warn('제공된 연습 PNG만 첨부할 수 있습니다. 파일은 전송되지 않았으며 이전 결과가 유지됩니다.');
    }catch{warn('연습 파일을 다시 확인해 주세요.');}
    finally{setChecking(false);}
  };
  return <fieldset ref={control} disabled={disabled||checking}>
    <legend>가상 원본 대조</legend>
    <p>아래 연습용 PNG를 받거나 바로 첨부하세요. 고정된 글자 모양을 비교합니다. 실제 사진은 사용할 수 없습니다.</p>
    {samples.map(s=><div key={s.id} className="lab-picks">
      <button type="button" onClick={()=>attach(s.id)} disabled={selected===s.id}>{s.label} {selected===s.id?'첨부됨':'첨부'}</button>
      {!disabled&&<a href={'data:image/png;base64,'+s.png} download={s.label+'.png'}>{s.label} 받기</a>}
    </div>)}
    <label>연습 PNG 선택<input type="file" accept="image/png" onChange={event=>{
      const file=event.target.files?.[0];event.target.value='';if(file)void read(file);
    }}/></label>
    {message&&<p role="alert">{message}</p>}
    {chosen&&<details open>
      <summary>첨부한 원본 보기 · {chosen.label}</summary>
      <img alt={chosen.label+' 원본 · 아래 표에서 판독값을 확인하세요.'} src={'data:image/png;base64,'+chosen.png} style={{width:'100%',maxWidth:740,height:'auto'}}/>
    </details>}
  </fieldset>;
}
