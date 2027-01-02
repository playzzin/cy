import React,{useCallback,useEffect,useRef,useState} from 'react';

type Voice={
  lang:string;continuous:boolean;interimResults:boolean;
  onresult:(e:{resultIndex?:number;results:ArrayLike<{0:{transcript:string}}>})=>void;
  onend:()=>void;onerror:()=>void;start:()=>void;stop:()=>void;abort:()=>void;
};
type Speech=new()=>Voice;
const engine=()=>{
  const w=window as typeof window&{SpeechRecognition?:Speech;webkitSpeechRecognition?:Speech};
  return w.SpeechRecognition||w.webkitSpeechRecognition;
};

export function Dictation({receive,disabled,interrupt}:{receive:(s:string)=>void;disabled:boolean;interrupt?:()=>void}){
  const [prompt,ask]=useState(false),[active,listening]=useState(false),[notice,say]=useState('');
  const ref=useRef<Voice>(),timer=useRef<number>();
  const onPause=useRef(interrupt);
  onPause.current=interrupt;
  const abort=useCallback(()=>{
    const r=ref.current;ref.current=undefined;
    window.clearTimeout(timer.current);r?.abort();listening(false);ask(false);
  },[]);
  useEffect(()=>{
    const hide=()=>{if(document.hidden)abort();};
    document.addEventListener('visibilitychange',hide);
    return ()=>{document.removeEventListener('visibilitychange',hide);abort();};
  },[abort]);
  useEffect(()=>{if(disabled)abort();},[abort,disabled]);
  const start=()=>{
    const Speech=engine();
    if(!Speech||ref.current||disabled||document.hidden)return;
    const r=new Speech();
    ref.current=r;r.lang='ko-KR';r.continuous=true;r.interimResults=true;
    r.onresult=e=>{
      if(ref.current!==r||document.hidden)return;
      const parts=Array.from(e.results,x=>x[0].transcript);
      const s=parts.join(' ').trim().slice(0,480);
      const changed=parts.slice(e.resultIndex??0);
      const stop=(part:string)=>/^(?:잠깐|일단)?(?:멈춰|중지|멈춰줘|일시정지)$/.test(part.replace(/[\s.!?]/g,''));
      if(changed.some(stop)||stop(changed.join(''))){
        abort();say('듣기를 멈췄습니다.');onPause.current?.();return;
      }
      receive(s);
    };
    r.onerror=()=>{if(r===ref.current){abort();say('인식이 중단됐습니다. 글로 입력하거나 다시 시도하세요.');}};
    r.onend=()=>{if(r===ref.current){ref.current=undefined;window.clearTimeout(timer.current);listening(false);ask(false);say('글을 확인하고 직접 실행하세요.');}};
    try{r.start();listening(true);say('듣는 중 · 최대 30초');timer.current=window.setTimeout(()=>{if(ref.current===r)r.stop();},30000);}
    catch{r.onerror();}
  };
  const supported=!!engine();
  return <div className="cy-dictation" style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',fontSize:13}}>
    {!prompt?<button className="ap-btn" type="button" disabled={disabled} onClick={()=>{ask(true);say('');}}>음성 입력</button>:
      !active?<><span>{supported?'브라우저의 음성 인식 서비스에 음성이 전송될 수 있습니다. 가상 업무만 말하세요. 현재 입력문이 바뀝니다.':'이 브라우저는 음성 인식을 지원하지 않습니다. 글로 요청해 주세요.'}</span>
        {supported&&<button className="ap-btn" type="button" onClick={start} disabled={disabled}>동의하고 듣기</button>}
        <button className="ap-btn" type="button" onClick={abort}>닫기</button></>:
      <button className="ap-btn" type="button" onClick={()=>{abort();say('듣기를 멈췄습니다. 글을 확인해 주세요.');}}>듣기 중지</button>}
    <span role="status">{notice}</span>
  </div>;
}
