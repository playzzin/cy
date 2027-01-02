import {useEffect,useRef,useState} from 'react';
import {Mic,Square} from 'lucide-react';

// Never fall back to a provider that streams audio. Do not install language packs.
export function Voice({input,disabled,write}){
  const [busy,setBusy]=useState(false);
  const [message,show]=useState('');
  const active=useRef(null);
  function cancel(){
    const previous=active.current;
    active.current=null;
    previous?.abort?.();
  }
  useEffect(()=>()=>cancel(),[]);
  useEffect(()=>{
    const hide=()=>{if(document.hidden){cancel();setBusy(false);show('');}};
    document.addEventListener('visibilitychange',hide);
    return ()=>document.removeEventListener('visibilitychange',hide);
  },[]);
  useEffect(()=>{if(disabled){cancel();show('');setBusy(false);}},[disabled]);
  async function toggle(){
    if(active.current){cancel();setBusy(false);show('');return;}
    const API=window.SpeechRecognition||window.webkitSpeechRecognition;
    const unavailable='이 기기에서 한국어 음성 인식을 쓸 수 없습니다. 키보드로 입력해 주세요.';
    if(!API?.available||!API.prototype||!('processLocally' in API.prototype)){show(unavailable);return;}
    let marker={};
    const initial=input.current.value;
    active.current=marker;
    setBusy(true);show('기기에서 음성 입력을 확인하고 있습니다.');
    try{
      const status=await API.available({langs:['ko-KR'],processLocally:true});
      if(active.current!==marker||document.hidden)return;
      if(status!=='available')throw Error();
      const api=new API();
      api.processLocally=true;
      if(api.processLocally!==true)throw Error();
      api.lang='ko-KR';
      api.interimResults=false;
      api.continuous=false;
      active.current=marker=api;
      api.onresult=event=>{
        if(active.current!==api||document.hidden)return;
        const spoken=event.results?.[0]?.[0]?.transcript?.trim();
        if(!spoken||initial!==input.current.value||initial.length+spoken.length+1>160){
          show('입력 중인 내용을 유지했습니다. 짧게 다시 말씀해 주세요.');return;
        }
        write([initial,spoken].filter(Boolean).join(' '));
        show('인식한 문장을 확인한 뒤 조회를 눌러 주세요.');
        input.current.focus();
      };
      api.onerror=()=>{if(active.current===api)show('음성을 듣지 못했습니다. 마이크 권한을 확인하거나 직접 입력해 주세요.');};
      api.onend=()=>{
        if(active.current!==api)return;
        active.current=null;setBusy(false);show(msg=>msg==='듣고 있습니다.'?'':msg);
      };
      api.start();show('듣고 있습니다.');
    }catch{
      if(active.current===marker){cancel();setBusy(false);show(unavailable);}
    }
  }
  return <>
    <button type="button" className="speak" aria-label={busy?'음성 입력 중지':'음성으로 입력'} aria-pressed={busy}
      disabled={disabled} onClick={toggle}>{busy?<Square size={17}/>:<Mic size={19}/>}</button>
    {message&&<button type="button" className="voice-hint" onClick={()=>show('')}><span role="status">{message}</span> ×</button>}
  </>;
}
