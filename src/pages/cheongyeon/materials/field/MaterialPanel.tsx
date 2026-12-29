import React, { useState } from 'react';
import { figure, sheets, widths } from '../catalog';
import { defaultPartChoice, getPartSpec } from '../partSpecs';
import { describeSpec, partSummary } from '../materialStudio';
import { saveBlob } from '../StudioTools';
import { FieldState } from './model';

export function MaterialPanel({state,set,items,update,snapshot}:{
    state:FieldState;set:(change:Partial<FieldState>)=>void;
    items:string[];update:(next:string[])=>void;snapshot:()=>Promise<Blob|undefined>;
}){
    const [choice,choose]=useState(defaultPartChoice);
    const [notice,say]=useState('');
    const [busy,lock]=useState(false);
    const assembly=sheets.find(s=>s.page===state.system)!.assembly!;
    const part=assembly.parts[state.part];
    const spec=getPartSpec(part,choice);
    const summary=spec&&describeSpec(spec,true);
    const entry=spec&&partSummary(spec);
    const file=spec?.block.pictures[0]||assembly.image;
    const exportPdf=async()=>{
        lock(true);
        try{
            const picture=await snapshot();
            const {selectionPdf}=await import('../selectionPdf');
            saveBlob(await selectionPdf('가상 현장',items,picture),'청연ENG_체험관_선택규격.pdf');
            say('선택한 규격을 PDF로 저장했습니다.');
        }catch{say('저장할 수 없습니다. 다시 시도해 주세요.');}
        finally{lock(false);}
    };
    return <>
        <div className="cyf-options">{([5,9] as const).map(page=><button key={page} aria-pressed={state.system===page}
            onClick={()=>set({view:'자재',system:page,part:0,xray:false})}>{page===5?'동바리':'비계'}</button>)}</div>
        <label>부재 선택<select aria-label="체험관 부재 선택" value={state.part} onChange={e=>set({view:'자재',part:+e.target.value,xray:false})}>
            {assembly.parts.map(([name],i)=><option key={i} value={i}>{name}</option>)}</select></label>
        <div className="cyf-part"><img alt="카탈로그 참고 그림" src={figure(file)}/><div><strong>{part[0]}</strong><p>{part[1]}</p></div></div>
        <div className="cyf-options">
            <button aria-pressed={state.view==='자재'&&!state.xray} onClick={()=>set({view:'자재',xray:false})}>단품 확대</button>
            <button aria-pressed={state.xray} onClick={()=>set({view:'자재',xray:true})}>결합부 투시</button>
            {state.system===9&&[6,7].includes(state.part)&&<button aria-pressed={state.lid}
                onClick={()=>set({xray:true,lid:!state.lid})}>{state.lid?'해치 닫기':'해치 열기'}</button>}
        </div>
        {spec&&summary&&entry?<><label>카탈로그 규격<select value={choice.index} onChange={e=>choose({...choice,index:+e.target.value})}>
            {spec.options.map((o,i)=><option key={i} value={i}>{o.row.slice(0,2).join(' · ')}</option>)}</select></label>
            {spec.platform&&<label>발판 폭<select value={choice.width} onChange={e=>choose({...choice,width:+e.target.value})}>
                {widths.map(w=><option key={w} value={w}>{w} mm</option>)}</select></label>}
            <div className="cyf-metrics"><strong>{summary.title}</strong><p>{summary.metrics.join(' · ')}</p>
                <small>카탈로그 {summary.source} · 선택 규격은 비교 목록에 적용됩니다.</small></div>
            <button className="cyf-accent" disabled={items.includes(entry)} onClick={()=>update([...items,entry])}>
                {items.includes(entry)?'목록에 담음':'비교 목록에 담기'}</button>
            <a href={'/company/materials'+spec.href}>원본 규격표 열기 ↗</a></>:<a href={'/company/materials?page='+part[2]}>{part[2]}쪽 규격표 확인 ↗</a>}
        {items.length>0&&<><h4>선택 규격 비교 · {items.length}건</h4>
            <div className="cyf-compare">{items.map((item,i)=><article key={item}>{item}
                <button aria-label={String(i+1)+'번째 선택 삭제'} onClick={()=>update(items.filter(v=>v!==item))}>삭제</button>
            </article>)}</div>
            <button disabled={busy} onClick={exportPdf}>{busy?'PDF 준비 중':'구성 PDF 저장'}</button></>}
        {notice&&<p role="status">{notice}</p>}
    </>;
}
