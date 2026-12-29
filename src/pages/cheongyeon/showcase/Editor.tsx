import React, { useEffect, useRef, useState } from 'react';
import { StageDialog } from './Stage';
import { Content, NewProject, Preview, defaults, motionLabels, publicProjects, publish, readContent, serialize } from './content';
import { sheets } from '../materials/catalog';
import { photoPath } from '../historyProjectData';
import { ProjectPicture } from '../ProjectPicture';
import { brands, useBrands } from '../CeoBrands';
import { ProjectSteps } from './Atlas';
import './editor.css';

// Only editable public fields are copied. Never store the ERP record, key, contacts or attachment URLs.
export function draftFromSite(site:{name:string;address?:string|null;startDate?:string|null;endDate?:string|null},id:number):NewProject {
    return {id,name:site.name,location:site.address||'',start:site.startDate?.slice(0,7)||'',end:site.endDate?.slice(0,7)||'',
        contractor:'',partner:'',scale:'',progress:false};
}

async function prepare(file:File){
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024) throw new Error();
    const img=await createImageBitmap(file);
    try{
        const scale=Math.min(1,1920/Math.max(img.width,img.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(img.width*scale); canvas.height=Math.round(img.height*scale);
        canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height);
        const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.9));
        if(blob?.type!=='image/webp') throw new Error();
        return blob;
    }finally{img.close();}
}

const tabs=['프로젝트','현장 등록','영상·브랜드','자재 규격','재생 설정'] as const;
const fields={name:'현장명',location:'공개 위치',start:'착공 월',end:'종료·예정 월',contractor:'시공사',partner:'협력사',scale:'공사 규모'};
type Asset={blob:Blob;url:string};
type Detail=Content['details'][string];
const empty:Detail={photos:[],milestones:[]};

function Proof({data,images}:{data:Content;images:Record<string,string>}){
    const list=useBrands();
    const rows=publicProjects({data,images});
    const cases=rows.ordered.filter(p=>p.id>=1000 || data.details[p.id] || data.featured.includes(p.id));
    return <section className="cy-proof">
        <h2>공개 전 미리보기</h2>
        <p>등록·변경한 공개 항목입니다. 영상은 재생을 누르면 외부 서비스에 연결됩니다.</p>
        <a href={'https://www.youtube.com/watch?v='+data.video} target="_blank" rel="noreferrer">회사소개 영상 재생 · {data.video}</a>
        <h3>대표 프로젝트 순서</h3><ol>{(data.featured.length?rows.featured:[]).map(p=><li key={p.id}>{p.name}</li>)}</ol>
        {cases.map(p=><article key={p.id}><h3>{p.name}</h3>
            <p>{p.location} · {p.contractor} · {p.partner} · {p.scale}</p>
            <div className="cy-row">{p.photos.map(img=><ProjectPicture key={img} src={photoPath(img)} alt={p.name}/>)}</div>
            <ProjectSteps project={p}/>
        </article>)}
        <h3>브랜드</h3>{list.map(b=><article key={b.name}><img src={b.logo} alt={b.name}/><b>{b.name} · {b.lead}</b><p>{b.description}</p></article>)}
        <h3>추가 규격</h3>{data.specs.map((s,i)=><p key={i}>{s.page}쪽 · {s.name} · {s.value} · {s.source}</p>)}
        <h3>페이지별 재생</h3>{Object.entries(data.motion).map(([k,m])=><p key={k}>{motionLabels[k as keyof typeof motionLabels]} · {m?.auto?'자동':'수동'} · {m?.speed}배</p>)}
    </section>;
}

export default function Editor({close}:{close:()=>void}) {
    const [data,set]=useState(defaults);
    const [previous,baseline]=useState('');
    const [tab,go]=useState<number>(0);
    const [message,say]=useState('공개 자료 확인 중');
    const [busy,lock]=useState(false);
    const [proof,review]=useState(false);
    const [consent,approve]=useState(false);
    const [id,select]=useState(7);
    const [brand,choose]=useState(0);
    const [sites,load]=useState<NewProject[]>([]);
    const [draft,fill]=useState(draftFromSite({name:''},1000));
    const [spec,write]=useState({page:5,name:'',value:'',source:''});
    const files=useRef(new Map<string,Asset>());
    const images=Object.fromEntries(Array.from(files.current,([name,v])=>[name,v.url]));
    const {projects}=publicProjects({data,images});
    const detail=data.details[id]||empty;
    const patch=(p:Partial<Content>)=>{set(old=>({...old,...p}));say('');approve(false);review(false);};
    const change=(p:Partial<Detail>)=>patch({details:{...data.details,[id]:{...detail,...p}}});
    const brandData=data.brands[brand]||{};
    const changeBrand=(p:Content['brands'][string])=>patch({brands:{...data.brands,[brand]:{...brandData,...p}}});
    useEffect(()=>{
        const controller=new AbortController();
        const cache=files.current;
        void readContent(controller.signal).then(content=>{
            if(!controller.signal.aborted){set(content);baseline(serialize(content));say('');}
        }).catch(()=>{if(!controller.signal.aborted)say('공개본을 확인하지 못해 편집을 잠갔습니다. 연결을 확인하고 다시 열어 주세요.');});
        return ()=>{controller.abort();cache.forEach(v=>URL.revokeObjectURL(v.url));};
    },[]);
    const pick=(label:string,accept:(name:string)=>void)=><label>{label}
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
            const file=e.target.files?.[0];e.target.value='';
            if(!file) return;
            lock(true);
            try{
                const blob=await prepare(file);
                const name=crypto.randomUUID()+'.webp';
                files.current.set(name,{blob,url:URL.createObjectURL(blob)});accept(name);
            }catch{say('12MB 이하 JPG·PNG·WebP 사진을 선택하세요.');}
            finally{lock(false);}
        }}/>
    </label>;
    const reorder=(index:number,dir:number)=>{
        const featured=[...data.featured];featured.splice(index+dir,0,...featured.splice(index,1));patch({featured});
    };
    const register=()=>{
        const next={...draft,id:Math.max(999,...data.projects.map(p=>p.id))+1};
        if(projects.some(p=>p.name.trim()===next.name.trim() && p.location.trim()===next.location.trim())){say('같은 이름·위치의 현장이 이미 있습니다.');return;}
        const updated={projects:[...data.projects,next]};
        try{serialize({...data,...updated});}catch{say('현장 정보와 공사기간을 모두 확인하세요.');return;}
        patch(updated);select(next.id);fill(draftFromSite({name:''},1000));go(0);
    };
    const preview=()=>{
        try{
            if(serialize(data)===previous){say('변경한 항목이 없습니다.');return;}
            review(true);say('');approve(false);
        }catch{say('영상 ID, 빈 문구, 사진 개수와 공정 기록을 확인하세요.');}
    };
    const save=async()=>{
        if(!proof||!consent||busy) return;
        lock(true);
        try{
            await publish(data,previous,new Map(Array.from(files.current,([k,v])=>[k,v.blob])));
            baseline(serialize(data));review(false);approve(false);
            files.current.forEach(v=>URL.revokeObjectURL(v.url));files.current.clear();
            say('공개 자료를 저장했습니다.');
        }catch(error){say((error as Error).message.includes('변경되었습니다')?'다른 관리자가 수정했습니다. 다시 열어 확인하세요.':'공개 저장을 완료하지 못했습니다. 권한과 연결을 확인하세요.');}
        finally{lock(false);}
    };
    const dismiss=()=>{
        if(busy)return;
        let dirty=!!previous;
        try{dirty=dirty && serialize(data)!==previous;}catch{dirty=true;}
        if(!dirty||window.confirm('저장하지 않은 변경을 닫을까요?'))close();
    };
    return <StageDialog title="회사소개 콘텐츠 관리" close={dismiss}>
        <div className="cy-editor cy-stage">
            <span className="cy-stage-kicker">CHEONGYEON ENG · ADMIN</span><h2>회사소개 콘텐츠 관리</h2>
            <p>편집 내용은 이 창에만 보관됩니다. 공개 승인 후 로그인 전 사이트와 청연 사이트 모드에 반영됩니다.</p>
            <fieldset disabled={busy||!previous}>
            {!proof && <><div className="cy-row">{tabs.map((label,i)=><button key={label} onClick={()=>{go(i);say('');}} aria-pressed={tab===i}>{label}</button>)}</div>
            {tab===0 && <>
                <label>현장 선택<select value={id} onChange={e=>select(+e.target.value)}>{projects.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
                <div className="cy-row"><button disabled={data.featured.includes(id)} onClick={()=>patch({featured:[...data.featured,id]})}>대표 프로젝트에 추가</button>
                {id>=1000 && <button onClick={()=>{
                    const details={...data.details};delete details[id];
                    patch({projects:data.projects.filter(p=>p.id!==id),details,featured:data.featured.filter(n=>n!==id)});select(7);
                }}>추가 실적 공개 목록에서 제외</button>}</div>
                {data.featured.map((n,i)=><div className="cy-row" key={n}><b>{i+1}. {projects.find(p=>p.id===n)?.name}</b>
                    <button disabled={!i} onClick={()=>reorder(i,-1)}>위로</button><button disabled={i===data.featured.length-1} onClick={()=>reorder(i,1)}>아래로</button>
                    <button onClick={()=>patch({featured:data.featured.filter(v=>v!==n)})}>대표 해제</button></div>)}
                <label>공정 기록 · 날짜와 작업 내용을 한 줄씩 입력<textarea key={id} defaultValue={detail.milestones.join('\n')}
                    onChange={e=>change({milestones:e.target.value.split('\n').filter(line=>line.trim())})}/></label>
                <label>확인된 적용 자재<select value={detail.system||''} onChange={e=>change({system:e.target.value?+e.target.value as 5|9:undefined})}>
                    <option value="">미확인</option><option value="5">시스템동바리</option><option value="9">시스템비계</option></select></label>
                {detail.photos.length<12 && pick('현장 사진 추가 · 최대 12장',file=>change({photos:[...detail.photos,file]}))}
                <div className="cy-row">{detail.photos.map(file=><button key={file} onClick={()=>change({photos:detail.photos.filter(f=>f!==file)})}>
                    <img alt="추가 사진" src={images[file]||photoPath(projects.find(p=>p.id===id)!.photos[detail.photos.indexOf(file)])}/>제외</button>)}</div>
            </>}
            {tab===1 && <>
                <div className="cy-row"><button onClick={async()=>{
                    lock(true);
                    try{
                        const {siteService}=await import('../../../services/siteService');
                        const list=(await siteService.getSites()).map(site=>draftFromSite(site,1000));
                        load(list);say(list.length?'현장을 선택하면 실적 초안이 자동으로 채워집니다.':'등록 현장이 없습니다.');
                    }catch{say('권한과 현장 목록을 확인하세요.');}finally{lock(false);}
                }}>ERP 현장 불러오기</button></div>
                {!!sites.length && <label>자동 등록할 현장<select defaultValue="" onChange={e=>fill(sites[+e.target.value])}>
                    <option value="" disabled>현장 선택</option>{sites.map((s,i)=><option key={i} value={i}>{s.name} · {s.location}</option>)}</select></label>}
                {Object.entries(fields).map(([key,label])=><label key={key}>{label}<input type={['start','end'].includes(key)?'month':'text'}
                    value={draft[key as keyof typeof fields]} onChange={e=>fill({...draft,[key]:e.target.value})}/></label>)}
                <label><input type="checkbox" checked={draft.progress} onChange={e=>fill({...draft,progress:e.target.checked})}/> 진행 중 · 종료 예정</label>
                <button className="cy-action" onClick={register}>연도별 실적 초안에 등록</button>
            </>}
            {tab===2 && <>
                <label>회사소개 YouTube 영상 ID · 11자리<input value={data.video} onChange={e=>patch({video:e.target.value.trim()})}/></label>
                <label>브랜드<select value={brand} onChange={e=>choose(+e.target.value)}>{brands.map((b,i)=><option key={i} value={i}>{b.name}</option>)}</select></label>
                <label>한 줄 소개<input value={brandData.lead??brands[brand].lead} onChange={e=>changeBrand({lead:e.target.value})}/></label>
                <label>상세 소개<textarea value={brandData.description??brands[brand].description} onChange={e=>changeBrand({description:e.target.value})}/></label>
                {pick('로고 교체',logo=>changeBrand({logo}))}
                <button className="cy-action" onClick={()=>changeBrand({logo:undefined,lead:undefined,description:undefined})}>기본 로고·문구 복원</button>
            </>}
            {tab===3 && <>
                <p>원본 카탈로그와 3D 치수는 유지합니다. 출처를 확인한 추가 규격만 입력하세요.</p>
                <label>카탈로그 페이지<select value={spec.page} onChange={e=>write({...spec,page:+e.target.value})}>{sheets.filter(s=>s.page>=3).map(s=><option key={s.page} value={s.page}>{s.page}쪽 · {s.title}</option>)}</select></label>
                {(['name','value','source'] as const).map((k,i)=><label key={k}>{['부재명','규격·단위','근거 문서·페이지'][i]}<input value={spec[k]} onChange={e=>write({...spec,[k]:e.target.value})}/></label>)}
                <button className="cy-action" disabled={![spec.name,spec.source,spec.value].every(v=>v.trim())} onClick={()=>{patch({specs:[...data.specs,spec]});write({...spec,name:'',value:'',source:''});}}>규격 추가</button>
                {data.specs.map((s,i)=><div className="cy-row" key={i}>{s.page}쪽 · {s.name} · {s.value} · {s.source}<button onClick={()=>patch({specs:data.specs.filter((_,n)=>n!==i)})}>제외</button></div>)}
            </>}
            {tab===4 && (Object.keys(motionLabels) as (keyof typeof motionLabels)[]).map(k=>{
                const m=data.motion[k]||{auto:k!=='materials',speed:1};
                return <div className="cy-row" key={k}><b>{motionLabels[k]}</b>
                    <label><input type="checkbox" checked={m.auto} onChange={e=>patch({motion:{...data.motion,[k]:{...m,auto:e.target.checked}}})}/> 자동 재생</label>
                    <select aria-label={motionLabels[k]+' 속도'} value={m.speed} onChange={e=>patch({motion:{...data.motion,[k]:{...m,speed:+e.target.value}}})}>
                        {[.75,1,1.25,1.5].map(n=><option key={n} value={n}>{n}배</option>)}</select></div>;
            })}</>}
            {proof && <Preview.Provider value={{data,images}}><Proof data={data} images={images}/>
                <label><input type="checkbox" checked={consent} onChange={e=>approve(e.target.checked)}/> 사진 사용 권한과 개인정보, 규격 출처를 확인하고 위 자료의 전체 공개를 승인합니다.</label>
            </Preview.Provider>}
            <footer className="cy-row">{proof?<><button onClick={()=>review(false)}>계속 편집</button><button disabled={!consent} onClick={save}>승인한 자료 공개</button></>:<button onClick={preview}>공개 전 미리보기</button>}</footer>
            </fieldset>
            <p role="status">{busy?'처리 중입니다.':message}</p>
        </div></StageDialog>;
}
