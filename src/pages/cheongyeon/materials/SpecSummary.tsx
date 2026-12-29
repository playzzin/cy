import React, { useState } from 'react';
import type { PartSpec } from './partSpecs';
import { describeSpec, partSummary, inquiryText } from './materialStudio';
import { saveBlob } from './StudioTools';

export function SpecSummary({spec,label}:{spec:PartSpec;label:string}) {
    const [items,setItems]=useState<string[]>([]);
    const [open,setOpen]=useState(false);
    const [status,setStatus]=useState('');
    const {title,metrics,source}=describeSpec(spec,false);
    const item=partSummary(spec);
    const text=inquiryText(label,items);
    const included=items.includes(item);
    return <div className="mc-spec-summary">
        <div className="mc-spec-focus" aria-live="polite">
            <strong>{title}</strong><small>참고 규격 · {source}</small>
        </div>
        <div className="mc-values">{metrics.map(metric=><span key={metric}>{metric}</span>)}</div>
        {spec.memberLength && <small>부재 자체 길이 {spec.memberLength} mm</small>}
        <div className="mc-spec-buttons">
            <button type="button" disabled={included} onClick={()=>{
                setItems([...items,item]);setStatus('');
            }}>{included?'규격 담음':'견적용 규격 담기'}</button>
            <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>구성 목록 ({items.length})</button>
        </div>
        {open && <div className="mc-inquiry">
            <small>직접 담은 규격만 포함합니다. 견적 요청은 자동 전송되지 않습니다.</small>
            {items.map((line,i)=><div key={line}><span>{line}</span>
                <button type="button" aria-label={i+1+'번째 규격 삭제'} onClick={()=>{
                    setItems(items.filter(v=>v!==line));setStatus('');
                }}>삭제</button></div>)}
            {!!items.length && <div className="mc-spec-buttons">
                <button type="button" onClick={async()=>{
                    try {await navigator.clipboard.writeText(text);setStatus('문의 문구를 복사했습니다.');}
                    catch {setStatus('복사가 제한되어 있습니다. 파일로 저장해 주세요.');}
                }}>문의 문구 복사</button>
                <button type="button" onClick={()=>saveBlob(new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'}),label+'_선택규격.txt')}>파일 저장</button>
            </div>}
            <small role="status">{status}</small>
        </div>}
    </div>;
}
