import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Mic,Square,Trash2} from 'lucide-react';
import {callAgent} from './AgentAccess';

export function encodePcm(samples:Float32Array){
  const n=Math.min(samples.length,320000);
  if(n<1600)throw new Error('녹음 시간이 짧습니다. 다시 녹음하세요.');
  const bytes=new Uint8Array(n*2+44),v=new DataView(bytes.buffer);
  const label=(i:number,text:string)=>{for(let j=0;j<text.length;j++)bytes[i+j]=text.charCodeAt(j);};
  label(0,'RIFF');v.setUint32(4,bytes.length-8,true);label(8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);
  v.setUint16(34,16,true);label(36,'data');v.setUint32(40,n*2,true);
  for(let i=0;i<n;i++)v.setInt16(44+2*i,Math.max(-32768,Math.min(32767,Math.round(samples[i]*32768))),true);
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(raw);
}
async function convert(blob:Blob){
  const ctx=new OfflineAudioContext(1,320000,16000);
  const buffer=await ctx.decodeAudioData(await blob.arrayBuffer());
  return encodePcm(buffer.getChannelData(0));
}
interface Props{revision:string;disabled:boolean;receive:(s:string)=>void;blocked:(e:unknown)=>boolean;onPending:(v:boolean)=>void}
export function MonthlySupportVoice({revision,disabled,receive,blocked,onPending}:Props){
  const session=useRef(0),recorder=useRef<MediaRecorder>(),clock=useRef<number>();
  const [phase,setPhase]=useState<'ready'|'waiting'|'recording'|'review'|'sending'>('ready');
  const [seconds,setSeconds]=useState(0),[error,setError]=useState('');
  const [clip,setClip]=useState<Blob>();
  const [url,setUrl]=useState('');
  const supported=typeof MediaRecorder!=='undefined'&&typeof OfflineAudioContext!=='undefined'&&!!navigator.mediaDevices?.getUserMedia;
  const release=useCallback(()=>{
    window.clearInterval(clock.current);
    const rec=recorder.current;
    recorder.current=undefined;
    if(rec&&rec.state!=='inactive')rec.stop();
    rec?.stream.getTracks().forEach(t=>t.stop());
  },[]);
  const clear=useCallback(()=>{
    session.current++;release();setClip(undefined);setPhase('ready');setSeconds(0);onPending(false);
  },[onPending,release]);
  useEffect(()=>{
    const onHidden=()=>{if(document.hidden){clear();setError('다른 화면으로 이동해 음성 입력을 닫았습니다.');}};
    if(phase!=='ready')document.addEventListener('visibilitychange',onHidden);
    return ()=>document.removeEventListener('visibilitychange',onHidden);
  },[phase,clear]);
  useEffect(()=>()=>{session.current++;release();},[release]);
  useEffect(()=>{
    if(!clip){setUrl('');return;}
    const src=URL.createObjectURL(clip);setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[clip]);
  const record=async()=>{
    const id=++session.current;
    setError('');setPhase('waiting');onPending(true);
    let stream:MediaStream|undefined;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(session.current!==id){stream.getTracks().forEach(t=>t.stop());return;}
      const rec=new MediaRecorder(stream),parts:Blob[]=[];
      recorder.current=rec;
      rec.ondataavailable=e=>{if(e.data.size&&session.current===id)parts.push(e.data);};
      rec.onerror=()=>{if(session.current===id){clear();setError('녹음에 실패했습니다. 직접 입력해 주세요.');}};
      rec.onstop=()=>{
        if(session.current!==id)return;
        release();
        if(!parts.length){clear();setError('녹음된 소리가 없습니다.');return;}
        setClip(new Blob(parts,{type:rec.mimeType}));setPhase('review');
      };
      rec.start();setPhase('recording');
      const started=Date.now();
      clock.current=window.setInterval(()=>{
        const s=Math.floor((Date.now()-started)/1000);setSeconds(s);
        if(s>=20)release();
      },250);
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      if(session.current===id){clear();setError('마이크를 사용할 수 없습니다. 직접 입력해 주세요.');}
    }
  };
  const send=async()=>{
    if(!clip||phase!=='review')return;
    const id=++session.current;
    setPhase('sending');setError('');
    try{
      const audio=await convert(clip);
      if(id!==session.current)return;
      const result=await callAgent<{text:string}>({action:'voice',revision,consent:true,audio},'aiAgentMonthlySupport');
      if(id===session.current){clear();receive(result.text);}
    }catch(e){
      if(id!==session.current)return;
      clear();
      if(!blocked(e))setError('음성 변환에 실패했습니다. 직접 입력하거나 다시 녹음해 주세요.');
    }
  };
  return <div className="cy-monthly-voice">
    {phase==='ready'?<>{supported&&<button type="button" disabled={disabled} onClick={record}><Mic size={16}/>녹음 시작</button>}
      <small>{supported?'가상 조건만 20초까지 녹음하세요. 변환을 누르면 음성이 Gemini로 전송됩니다.':'이 브라우저는 녹음을 지원하지 않습니다. 직접 입력해 주세요.'}</small></>:
    <><span role="status">{phase==='recording'?'녹음 중 · '+seconds+'초':phase==='waiting'?'마이크 확인 중':
      phase==='sending'?'음성 변환 중':'녹음 종료 · 내용을 들어보고 변환하세요.'}</span>
      {phase==='recording'&&<button type="button" onClick={release}><Square size={15}/>녹음 종료</button>}
      {phase==='review'&&url&&<><audio aria-label="녹음한 요청" controls src={url}><track kind="captions"/></audio>
        <button type="button" onClick={send}>Gemini로 음성 변환</button></>}
      {phase!=='sending'&&<button type="button" onClick={clear}><Trash2 size={15}/>취소</button>}</>}
    {error&&<small role="alert">{error}</small>}
  </div>;
}
