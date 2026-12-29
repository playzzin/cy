import React, { useState } from 'react';
import { MapPinned, Pause, Play } from 'lucide-react';
import korea from '../flow/korea.json';
import { coordinates, resolveArea } from '../flow/geoIndex';
import { HistoryProject, periodLabel, photoPath } from '../historyProjectData';
import { ProjectPicture } from '../ProjectPicture';
import { useStage } from './Stage';
import './atlas.css';

export function floors(scale: string) {
    const heights = Array.from(scale.matchAll(/지상\s*(?:최고\s*)?(\d+)\s*층/g), m => Number(m[1]));
    const height = heights[heights.length - 1];
    return !height ? '층수 미분류' : height < 20 ? '20층 미만' : height < 40 ? '20~39층' : '40층 이상';
}

export function profile(p: HistoryProject) {
    const city = resolveArea(p.location) || '';
    return { project: p, city, region: city.split(' ')[0] || '지역 미분류', contractor: p.contractor, size: floors(p.scale) };
}

export function Country({ children, focus }: React.PropsWithChildren<{ focus?: string }>) {
    return <svg viewBox="-210 -320 500 660" className="cy-country" aria-label="대한민국 지역 지도">
        {korea.map.map(({ name, d }) => <path key={name} d={d} stroke="#fff" strokeWidth="1.8"
            fill={focus && name.includes(focus) ? '#77c9c2' : '#c2dae4'} />)}
        {children}
    </svg>;
}

type Props = { projects: HistoryProject[]; open: (p: HistoryProject, group: HistoryProject[]) => void };
const fields = { region: '지역', contractor: '시공사', size: '지상 규모' };
type Field = keyof typeof fields;
export default function Atlas({ projects, open }: Props) {
    const entries = React.useMemo(() => projects.map(profile), [projects]);
    const first = Math.min(...projects.map(p => p.startYear));
    const last = Math.max(new Date().getFullYear(), ...projects.map(p => p.startYear));
    const stage = useStage(last - first + 1, 1750, last - first, false);
    const year = stage.index + first;
    const [filter, set] = useState({ region:'', contractor:'', size:'' });
    const [by, compare] = useState<Field>('region');
    const keys = Object.keys(fields) as Field[];
    const rows = entries.filter(row => row.project.startYear <= year && keys.every(k => !filter[k] || row[k] === filter[k]));
    const group = rows.map(r => r.project);
    const counts = Array.from(new Set(rows.map(r => r[by]))).map(key => ({ key, count: rows.filter(r => r[by] === key).length }))
        .sort((a,b) => b.count - a.count);
    const nodes: { x:number; y:number; items:HistoryProject[] }[] = [];
    for (const { city, project } of rows) {
        if (!coordinates[city]) continue;
        const [x,y] = coordinates[city];
        const near = nodes.find(n => Math.hypot(x-n.x, y-n.y) < 45);
        if (near) near.items.push(project);
        else nodes.push({x,y,items:[project]});
    }
    return <div ref={stage.ref} className="cy-stage cy-atlas">
        <div className="cy-row">{keys.map(k => <select key={k} aria-label={fields[k]} value={filter[k]}
            onChange={e => { stage.toggle(false); set({ ...filter, [k]:e.target.value }); }}>
            <option value="">{fields[k]} 전체</option>
            {Array.from(new Set(entries.map(r=>r[k]))).sort().map(value=><option key={value}>{value}</option>)}
        </select>)}<button onClick={()=>{ set({region:'',contractor:'',size:''}); stage.select(last-first); }}>초기화</button></div>
        <div className="cy-atlas-grid"><div className="cy-atlas-map">
            <strong>{year}<small>누적 {rows.length}건</small></strong>
            <Country focus={filter.region}>{nodes.map(({ x,y,items }) => {
                const show = () => { stage.toggle(false); open(items[0], items.length===1 ? group : items); };
                return <g key={x+','+y} transform={'translate('+x+' '+y+')'} tabIndex={0} role="button"
                    aria-label={items[0].name+' 주변 '+items.length+'건'} onClick={show}
                    onKeyDown={e=>{ if(['Enter',' '].includes(e.key)) { e.preventDefault(); show(); } }}>
                    <circle r={24} fill="#168a8050"/><circle r="19" fill="#006b64"/>
                    <text textAnchor="middle" fill="#fff" y="7" fontSize="21" fontWeight="800">{items.length}</text>
                </g>;
            })}</Country>
            <div className="cy-row"><button aria-label={stage.playing?'연도 정지':'연도 재생'} onClick={()=>{
                if(!stage.playing && year===last) stage.set(0);
                stage.toggle(!stage.playing);
            }}>{stage.playing?<Pause size={16}/>:<Play size={16}/>}</button>
            <input type="range" min={first} max={last} value={year} aria-label="누적 기준 연도" onChange={e=>stage.select(+e.target.value-first)}/></div>
            <small>착공 연도 기준 · 인접 시군구 묶음 · 위치 미확인 {rows.filter(r=>!coordinates[r.city]).length}건</small>
        </div>
        <div><div className="cy-row">{keys.map(k=><button key={k} aria-pressed={k===by} onClick={()=>compare(k)}>{fields[k]}별</button>)}</div>
        <div className="cy-atlas-stats">{counts.map(({key,count})=><div key={key}><span>{key}</span>
            <i style={{width:100*count/counts[0].count+'%'}}/>{count}건</div>)}</div>
        {!rows.length && <p>선택한 연도와 조건에 맞는 현장이 없습니다.</p>}
        <div className="cy-atlas-results">{[...group].reverse().map(p=><button key={p.id} onClick={()=>{stage.toggle(false); open(p,group);}}>
            <span><ProjectPicture src={p.photos[0] && photoPath(p.photos[0])} loading="lazy" alt="" /></span>
            <span>{p.name}<small>{p.contractor} · {periodLabel(p)}</small></span>
        </button>)}</div></div></div>
    </div>;
}

export function Explorer({ projects, open, portfolio }: Props & { portfolio?:boolean }) {
    const [map, toggle] = useState(false);
    const [choice, select] = useState(0);
    const p = projects[choice] || projects[0];
    return <div className="cy-explorer">
        {portfolio && <article className="cy-stage cy-portfolio">
            <div><span className="cy-stage-kicker">PROJECT FILE · {String(choice+1).padStart(2,'0')}</span>
                <h2>{p.name}</h2><p>{p.scale}</p>
                <div className="cy-row"><select aria-label="공정 기록 현장" value={choice} onChange={e=>select(+e.target.value)}>
                    {projects.map((project,i)=><option key={project.id} value={i}>{project.name}</option>)}
                </select><button onClick={()=>open(p,projects)}>사진과 공사 개요</button></div>
            </div><ProjectSteps project={p} />
        </article>}
        <button className="cy-action" type="button" aria-expanded={map} onClick={()=>toggle(!map)}><MapPinned size={18}/>{map?'지도 닫기':'전국 지도 보기'}</button>
        {map && <Atlas projects={projects} open={open}/>}
    </div>;
}

export function ProjectSteps({project:p}:{project:HistoryProject}) {
    const [start,end] = periodLabel(p).split(' – ');
    return <div className="cy-steps">
        <div><b>착공</b> {start}</div>
        {p.milestones?.map((step,i)=><div key={i}>{step}</div>)}
        <div><b>{p.status ? p.status+' · 종료 예정' : '공사기간 종료'}</b> {end}</div>
        <small>{p.system ? '적용 자재' : '공법 참고용 · 현장 적용 여부 미확인'}</small>
        <div className="cy-row">{[5,9].filter(page=>!p.system || page===p.system).map(page=>
            <a key={page} href={'/company/materials?page='+page}>{page===5?'시스템동바리':'시스템비계'} 3D</a>)}</div>
    </div>;
}
