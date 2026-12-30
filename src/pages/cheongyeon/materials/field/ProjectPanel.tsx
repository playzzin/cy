import React, { useState } from 'react';
import { HistoryProject, periodLabel, photoPath } from '../../historyProjectData';
import { ProjectPicture } from '../../ProjectPicture';
import { useCompanyActivity } from '../../companyActivity';
// Match Day's stylesheet order in this lazy chunk (DocumentWorkflow before stories).
import { Records } from '../../showcase/Day';
import { LiveTotals } from '../../showcase/NetworkTour';
import { buildings, Building } from './model';

export function ProjectPanel({project,rows,select,type,change}:{
    project?:HistoryProject;rows:HistoryProject[];select:(id:number)=>void;type:Building;change:(typ:Building)=>void;
}){
    const [photo,show]=useState(0);
    return <>
        <label>공개 프로젝트<select value={project?.id||0} onChange={e=>{select(+e.target.value);show(0);}}>
            <option value={0}>가상 예시만 보기</option>
            {rows.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        {project&&<>
            <figure className="cyf-picture"><ProjectPicture alt={project.name} src={project.photos[photo]&&photoPath(project.photos[photo])}/>
                {project.photos.length>1&&<button onClick={()=>show((photo+1)%project.photos.length)}>사진 {photo+1} / {project.photos.length} ›</button>}
            </figure>
            <strong>{project.name}</strong><p>{project.location}</p><p>{periodLabel(project)} · {project.contractor}</p>
            <p>{project.scale}</p>
            {project.milestones?.map((s,i)=><p key={i}>{s}</p>)}
            <p>{project.system?'공개 적용 자재 · '+(project.system===9?'시스템비계':'시스템동바리'):'현장 적용 자재 미확인'}</p>
        </>}
        <h4>함께 볼 가상 모형</h4>
        <div className="cyf-options">{(Object.keys(buildings) as Building[]).map(k=>
            <button key={k} aria-pressed={k===type} onClick={()=>change(k)}>{buildings[k].name}</button>)}</div>
        <small>사진과 공사 정보는 공개 실적입니다. 체험 모형은 선택한 건물 유형의 공통 예시로 실제 현장의 구조와 다를 수 있습니다.</small>
    </>;
}

export function Operations({phase}:{phase:number}){
    const feed=useCompanyActivity();
    const [choice,choose]=useState<number>();
    const current=choice??(phase<4?4:phase<8?5:6);
    return <>
        <LiveTotals feed={feed}/>
        <small>선택한 프로젝트와 무관한 청연 전체 집계입니다. 차량·인력 배치와 서류 흐름은 예시입니다.</small>
        <h4>현장 앱에서 본사 ERP로</h4>
        <div className="cyf-options">{['출역 기록','공수 집계','서류 전달'].map((s,i)=>
            <button key={s} onClick={()=>choose(i+4)} aria-pressed={current===i+4}>{s}</button>)}</div>
        <div className="cyf-records"><Records key={current} step={current}/></div>
        <p>{['작업자가 현장에 도착하면 팀장이 앱에서 출역을 기록합니다.','본사에서 작업일보와 공수를 확인해 정산 자료로 정리합니다.','근로자·임대사·건설사별로 명세서와 증빙을 준비합니다.'][current-4]}</p>
        <small>실제 출역 등록, 지급, 세금계산서 발행 또는 외부 전송은 발생하지 않습니다.</small>
    </>;
}
