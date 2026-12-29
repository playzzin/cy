import React, { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Layers, ListOrdered, Pause, Play, X } from 'lucide-react';
import { presets, type Preset } from './materialStudio';

type Item={part:number;name:string};
type Controls={
    items:Item[];
    layerIds:number[];
    hidden:readonly number[];
    toggle:(id:number)=>void;
    stage:number;
    advance:(step:number)=>void;
    play:boolean;
    setPlay:(value:boolean)=>void;
    preset:(view:Preset)=>void;
    capture:()=>Promise<void>;
};

export function StudioTools({items,layerIds,hidden,toggle,stage,advance,play,setPlay,preset,capture}:Controls) {
    const [layers,setLayers]=useState(false);
    const [error,failed]=useState(false);
    const toolbar=useRef<HTMLDivElement>(null);
    const last=items.length-1;
    const touring=stage>=0;
    useEffect(()=>{
        if(!touring || !play || !toolbar.current) return;
        if(stage>=last) {setPlay(false);return;}
        // Do not advance while the user has left the viewer or changed tabs.
        let visible=false;
        let timer:number|undefined;
        const sync=()=>{
            clearTimeout(timer);
            if(visible && !document.hidden) timer=window.setTimeout(()=>advance(stage+1),1900);
        };
        const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();});
        observer.observe(toolbar.current.closest('.mc-viewer')!);
        document.addEventListener('visibilitychange',sync);
        return ()=>{
            clearTimeout(timer);
            observer.disconnect();
            document.removeEventListener('visibilitychange',sync);
        };
    },[advance,play,touring,stage,last,setPlay]);
    const go=(i:number)=>{setPlay(false);advance(i);};
    return <div className="mc-studio" ref={toolbar}>
        <div className="mc-angles" role="group" aria-label="빠른 시점">
            {(Object.keys(presets) as Preset[]).map(key=>
                <button type="button" key={key} onClick={()=>preset(key)}>{presets[key]}</button>)}
        </div>
        <div className="mc-studio-actions">
            <button type="button" aria-pressed={touring} onClick={()=>{
                setLayers(false);
                advance(touring ? -1 : 0);
                setPlay(!touring && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
            }}>{touring ? <X/> : <ListOrdered/>}{touring?'단계 종료':'단계 조립'}</button>
            {!touring && layerIds.length>0 && <button type="button" aria-expanded={layers} onClick={()=>setLayers(v=>!v)}>
                <Layers/>부재 표시{hidden.length>0 && ' · '+hidden.length}</button>}
            <button type="button" onClick={async()=>{failed(false);try{await capture();} catch {failed(true);}}}>
                <Camera/>PNG 저장</button>
        </div>
        {error && <span role="alert">이미지를 저장하지 못했습니다. 다시 시도해 주세요.</span>}
        {layers && !touring && layerIds.length>0 && <div className="mc-layers" role="group" aria-label="표시할 부재">
            {items.filter(i=>layerIds.includes(i.part)).map(({name,part})=>
                <label key={part}><input type="checkbox" checked={!hidden.includes(part)} onChange={()=>toggle(part)}/>{name}</label>)}
            <small>표시만 변경됩니다. 실제 설치 조건은 설계도서에서 확인하세요.</small>
        </div>}
        {touring && <div className="mc-sequence">
            <div role="status">{stage+1} / {items.length}　{items[stage]?.name}</div>
            <button type="button" aria-label="이전 단계" disabled={!stage} onClick={()=>go(stage-1)}><ChevronLeft/></button>
            <button type="button" aria-label={play?'단계 일시정지':stage===last?'단계 다시 재생':'단계 재생'}
                onClick={()=>{if(stage===last) advance(0);setPlay(!play);}}>{play?<Pause/>:<Play/>}</button>
            <button type="button" aria-label="다음 단계" disabled={stage===last} onClick={()=>go(stage+1)}><ChevronRight/></button>
            <progress value={stage+1} max={items.length} aria-label="조립 예시 진행도"/>
            <small>부재를 구분하기 위한 예시입니다. 실제 시공 순서는 현장 계획을 따르세요.</small>
        </div>}
    </div>;
}

export function saveBlob(blob:Blob,name:string) {
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=name;
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
