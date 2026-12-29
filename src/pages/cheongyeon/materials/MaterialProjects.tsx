import React, { useState } from 'react';
import { historyProjects, photoPath } from '../historyProjectData';
import { ProjectPicture } from '../ProjectPicture';
import { ProjectDetails } from '../HistoryProjects';
import { useSiteMode } from '../../../contexts/SiteModeContext';

export default function MaterialProjects() {
    const {isDarkMode}=useSiteMode();
    const [project,setProject]=useState(historyProjects[0]);
    const [open,setOpen]=useState(false);
    return <div className="mc-site-pick">
        <select aria-label="시공 현장 선택" value={project.id} onChange={event=>{
            const id=Number(event.target.value);
            setProject(historyProjects.find(item=>item.id===id)!);
        }}>
            {historyProjects.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}
        </select>
        <button type="button" className="mc-site-photo" onClick={()=>setOpen(true)}>
            <ProjectPicture src={project.photos[0] && photoPath(project.photos[0])} alt="" />
            <strong>{project.name}</strong>
            <span>시공실적 상세 보기 ↗</span>
        </button>
        <p>청연의 시공실적 자료입니다. 이 현장의 해당 자재 사용 여부는 확인되지 않았습니다.</p>
        {open && <ProjectDetails project={project} dark={isDarkMode} onClose={()=>setOpen(false)} />}
    </div>;
}
