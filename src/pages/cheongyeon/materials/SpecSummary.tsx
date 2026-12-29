import React, { useState } from 'react';
import type { PartSpec } from './partSpecs';
import { describeSpec, partSummary, inquiryText } from './materialStudio';
import { saveBlob } from './StudioTools';

export function SpecSummary({spec,label,snapshotRef}:{spec:PartSpec;label:string;snapshotRef?:React.MutableRefObject<(() => Promise<Blob|undefined>) | undefined>}) {
    const [items,setItems]=useState<string[]>([]);
    const [busy,saving]=useState(false);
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
            <section className="mc-compare" aria-label="선택 규격 비교">{items.map((line,i)=><article key={line}><strong>{line.split(' | ')[0]}</strong><span>{line.split(' | ')[1]}</span>
                <button type="button" aria-label={i+1+'번째 규격 삭제'} onClick={()=>{
                    setItems(items.filter(v=>v!==line));setStatus('');
                }}>삭제</button></article>)}</section>
            {!!items.length && <div className="mc-spec-buttons">
                <button type="button" onClick={async()=>{
                    try {await navigator.clipboard.writeText(text);setStatus('문의 문구를 복사했습니다.');}
                    catch {setStatus('복사가 제한되어 있습니다. 파일로 저장해 주세요.');}
                }}>문의 문구 복사</button>
                <button type="button" onClick={()=>saveBlob(new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'}),label+'_선택규격.txt')}>파일 저장</button>
            </div>}
            {!!items.length && <div className="mc-spec-buttons"><button type="button" disabled={busy} onClick={async()=>{
                saving(true);
                try {
                    const picture=await snapshotRef?.current?.();
                    const {selectionPdf}=await import('./selectionPdf');
                    saveBlob(await selectionPdf(label,items,picture),label+'_선택규격.pdf');
                    setStatus(picture?'뷰어 사진과 규격 목록을 저장했습니다.':'규격 목록을 저장했습니다.');
                }catch{setStatus('PDF를 만들 수 없습니다. 파일 저장을 이용해 주세요.');}
                finally{saving(false);}
            }}>{busy?'준비 중':'구성 PDF 저장'}</button></div>}
            <small role="status">{status}</small>
        </div>}
    </div>;
}
