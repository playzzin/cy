import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { historyProjects, HistoryProject } from '../historyProjectData';

const filename=z.string().regex(/^[a-f0-9-]{36}\.webp$/);
const text=z.string().trim().min(1).max(200);
const month=z.string().regex(/^(19|20)\d\d-(0[1-9]|1[0-2])$/);
const card=z.object({
    id:z.number().int().min(1000).max(9999999),name:text,location:text,contractor:text,
    partner:text,scale:text,start:month,end:month,progress:z.boolean()
}).strict().refine(row=>row.end>=row.start,'공사기간을 확인하세요.');
const digits=z.string().regex(/^[1-9]\d{0,6}$/);
const addon=z.object({
    photos:z.array(filename).max(12),milestones:z.array(text).max(20),
    system:z.union([z.literal(5),z.literal(9)]).optional()
}).strict();
const schema=z.object({
    video:z.string().regex(/^[\w-]{11}$/), featured:z.array(z.number().int().positive()).max(100),
    projects:z.array(card).max(500),
    details:z.record(digits,addon),
    brands:z.record(z.string().regex(/^[0-4]$/),z.object({logo:filename.optional(),lead:text.optional(),description:z.string().trim().min(1).max(500).optional()}).strict()),
    specs:z.array(z.object({page:z.number().int().min(3).max(26),name:text,value:text,source:text}).strict()).max(300),
    motion:z.record(z.enum(['home','greeting','business','history','projects','organization','materials']),
        z.object({auto:z.boolean(),speed:z.union([z.literal(.75),z.literal(1),z.literal(1.25),z.literal(1.5)])}).strict())
}).strict().superRefine((data,ctx)=>{
    const ids=[...historyProjects,...data.projects].map(p=>p.id);
    if(new Set(ids).size!==ids.length || new Set(data.featured).size!==data.featured.length ||
        [...data.featured,...Object.keys(data.details).map(Number)].some(id=>!ids.includes(id))){
        ctx.addIssue({code:'custom',message:'중복되거나 없는 현장입니다.'});
    }
});
export type Content=z.infer<typeof schema>;
export type NewProject=Content['projects'][number];
export const defaults:Content={video:'itZAJ91VXLM',featured:[],projects:[],details:{},brands:{},specs:[],motion:{}};
export const motionLabels={home:'회사소개 · 청연의 하루',history:'시공실적 · 표지',projects:'프로젝트 · 표지',greeting:'대표인사말 · 브랜드',business:'사업영역 · 공정',organization:'네트워크 · 통합 관제',materials:'자재소개 · 공정 체험'};
export const manifest='public/company/showcase-v1.csv';
const folder='public/company/showcase/';
const bucket=process.env.REACT_APP_FIREBASE_STORAGE_BUCKET;
const url=(path:string)=>'https://firebasestorage.googleapis.com/v0/b/'+bucket+'/o/'+encodeURIComponent(path)+'?alt=media';
export const publicImage=(file:string)=>url(folder+file);
export function serialize(data:Content){
    const value=JSON.stringify(schema.parse(data));
    if(value.length>750000) throw new Error('공개 자료의 크기를 줄여 주세요.');
    return 'version,content\n1,"'+value.replace(/"/g,'""')+'"\n';
}
export function parseContent(csv:string):Content {
    if(csv.length>1700000 || !csv.startsWith('version,content\n1,"') || !csv.endsWith('"\n')) throw new Error('지원하지 않는 자료입니다.');
    return schema.parse(JSON.parse(csv.slice('version,content\n1,"'.length,-2).replace(/""/g,'"')));
}
export async function readContent(signal?:AbortSignal) {
    if(!bucket) return defaults;
    const r=await fetch(url(manifest),{cache:'no-cache',credentials:'omit',signal});
    if(r.status===404) return defaults;
    if(!r.ok) throw new Error('공개본 읽기 실패');
    return parseContent(await r.text());
}

type Snapshot={data:Content;images?:Record<string,string>};
export const Preview=createContext<Snapshot|undefined>(undefined);
let pending:Promise<Content>|undefined;
let latest=defaults;
const listeners=new Set<(data:Content)=>void>();
export function applyContent(data:Content){
    latest=data;
    listeners.forEach(fn=>fn(data));
}
export function useContent(){
    const preview=useContext(Preview);
    const [data,set]=useState(latest);
    useEffect(()=>{
        if(preview || !bucket || process.env.NODE_ENV==='test') return;
        listeners.add(set);
        if(!pending) {
            pending=readContent(AbortSignal.timeout?.(8000)).then(value=>{applyContent(value);return value;}).catch(()=>latest);
            window.setTimeout(()=>{pending=undefined;},60000);
        }
        return ()=>{listeners.delete(set);};
    },[preview]);
    return preview || {data};
}
export function useMotionPlan(page:keyof typeof motionLabels) {
    const {data}=useContent();
    return data.motion[page] || {auto:page!=='materials',speed:1};
}
export function publicProjects({data,images}:Snapshot) {
    const rows:HistoryProject[]=data.projects.map(p=>{
        const [startYear,startMonth]=p.start.split('-').map(Number);
        const [endYear,endMonth]=p.end.split('-').map(Number);
        const status=p.progress?'진행중':'';
        return {id:p.id,name:p.name,location:p.location,contractor:p.contractor,scale:p.scale,partner:p.partner,
            startYear,startMonth,endYear,endMonth,status,photos:[],
            period:startYear+'년 '+startMonth+'월 ~ '+endYear+'년 '+endMonth+'월'+(status?' ('+status+')':'')};
    });
    const projects=[...historyProjects,...rows].map(p=>{
        const a=data.details[p.id];
        return a?{...p,...a,photos:[...a.photos.map(file=>images?.[file] || publicImage(file)),...p.photos]}:p;
    }).sort((a,b)=>a.startYear-b.startYear||(a.startMonth||13)-(b.startMonth||13)||a.id-b.id);
    const first=data.featured.map(id=>projects.find(p=>p.id===id)!).filter(Boolean);
    const ordered=[...first,...projects.filter(p=>!data.featured.includes(p.id))];
    return {projects,ordered,featured:first.length?first:projects};
}
export function useProjects(){
    const {data,images}=useContent();
    return useMemo(()=>publicProjects({data,images}),[data,images]);
}
export function assets(data:Content){
    return new Set([...Object.values(data.details).flatMap(d=>d.photos),...Object.values(data.brands).map(b=>b.logo).filter((s):s is string=>!!s)]);
}
export async function publish(data:Content,previous:string,files:Map<string,Blob>){
    const csv=serialize(data);
    const [{storage},{ref,uploadBytes,uploadString}]=await Promise.all([import('../../../config/firebase'),import('firebase/storage')]);
    const verify=async()=>{if(serialize(await readContent())!==previous) throw new Error('공개본이 변경되었습니다. 다시 열어 확인하세요.');};
    await verify();
    for(const file of assets(data)){
        const blob=files.get(file);
        if(blob) await uploadBytes(ref(storage,folder+file),blob,{contentType:'image/webp',cacheControl:'public,max-age=31536000,immutable'});
    }
    if(files.size) await verify();
    await uploadString(ref(storage,manifest),csv,'raw',{contentType:'text/csv',cacheControl:'no-cache'});
    applyContent(parseContent(csv));
}
