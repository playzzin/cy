import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {getPositions,readAgentPosition,requireFeature} from '../positionPolicy';
import {hasMenu} from '../menuCommands';
import {isLabAttendance} from '../attendanceLedger';
import {monthAt,shift,teams,sites,practice} from '../monthlySupport/ledger';
import {AI_GROUP_LABELS,canUseRollingMonth} from '../contract';
import {readSavedAnalyses} from '../savedAnalyses';
import {context,lab} from '../monthlySupport/access';
import {supportPreview} from '../monthlySupport/preview';
import {changed,check,dayAt,denied,invalid} from '../menuReports/table';
import {hash} from '../routines/storage';
import type {Grant} from './plan';

type Cell=string|number;
export type Sheet={title:string;columns:string[];rows:Cell[][];note:string;choices?:{value:string;label:string}[]};
const kinds=['workerDays','externalSides','internalMatch','savedList','savedMonth','weekUsage','roleMenu'] as const;
type Kind=typeof kinds[number];
type Query={kind:Kind;month:string;pick:string;part:string};
type Tx=FirebaseFirestore.Transaction;
type Document=FirebaseFirestore.DocumentData;
const total=(values:number[])=>Math.round(values.reduce((s,v)=>s+v,0)*1000)/1000;
const group=<T>(arr:T[],key:(x:T)=>string)=>{
  const map=new Map<string,T[]>();
  for(const item of arr){const k=key(item);if(!map.has(k))map.set(k,[]);map.get(k)!.push(item);}
  return [...map.entries()].sort(([a],[b])=>a.localeCompare(b,'ko',{numeric:true}));
};

export function workerDays(docs:Document[],pick:string,duplicates:boolean):Sheet{
  const entries=docs.flatMap(d=>(d.workers||[]).filter((w:Document)=>w&&!w.deletedAt&&!w.isDeleted&&!['cancelled','deleted'].includes(w.status))
    .map((w:Document)=>({worker:String(w.workerId||''),name:String(w.name||''),team:String(w.teamName||w.teamId||''),id:d.id as string,
      date:d.date as string,site:d.siteName as string,days:w.manDay as number}))) as {worker:string;name:string;team:string;id:string;date:string;site:string;days:number}[];
  check(entries.every(e=>e.worker&&Number.isFinite(e.days)&&e.days>=0&&e.days<=3));
  const choices=group(entries,r=>r.worker).map(([value,[r]])=>({value,label:r.name+' · '+r.team+' · '+value.slice(-8)}));
  if(!pick)return {title:'작업자 선택',columns:[],rows:[],choices,note:choices.length?'작업자의 소속과 식별 번호를 확인해 선택하세요. 같은 이름도 각각 구분합니다.':'해당 월 일보가 없습니다.'};
  const selected=entries.filter(r=>r.worker===pick);
  if(!selected.length)return changed();
  const dates=group(selected,r=>r.date);
  const repeat=dates.filter(([,lines])=>lines.length>1);
  return {title:'작업자 월 공수 · '+choices.find(c=>c.value===pick)!.label,columns:['일자','현장','근거 일보','공수','일자 중복'],
    rows:(duplicates?repeat:dates).flatMap(([date,lines])=>lines.map(r=>[date,r.site,r.id,r.days,lines.length>1?'확인 필요':'없음'])),
    note:'월 '+total(selected.map(r=>r.days))+'공수 · 중복 '+repeat.length+'일 · 같은 날짜의 일보를 임의로 합치거나 삭제하지 않습니다.'};
}
type SupportRow={id?:string;date:string;site:string;teamName:string;target:string;manDay:number;billingAmount:number;expense:number};
export function supportSides(out:SupportRow[],incoming:SupportRow[],internal:boolean,pick:string,onlyDiff:boolean,direction=''):Sheet{
  if(!internal){
    const teams=Array.from(new Set([...out.map(x=>x.teamName),...incoming.map(x=>x.target)])).sort();
    if(pick&&!teams.includes(pick))return invalid('해당 팀의 지원 내역이 없습니다.');
    const side=direction==='incoming'?'온 곳':direction==='outgoing'?'간 곳':'';
    const rows=teams.filter(t=>!pick||pick===t).flatMap(t=>[out.filter(r=>r.teamName===t),incoming.filter(r=>r.target===t)].map((lines,i)=>
      [t,i?'온 곳':'간 곳',lines.length,total(lines.map(r=>r.manDay)),total(lines.map(r=>r.billingAmount)),total(lines.map(r=>r.expense)),total(lines.map(r=>r.billingAmount+r.expense))]));
    return {title:'외부지원 · '+(side||'방향별')+' 소계',columns:['팀','방향','건수','공수','노무비','경비','합계'],
      note:'간 곳은 파견팀, 온 곳은 지원받은 팀 기준입니다. 계좌는 제외했습니다.',
      rows:side?rows.filter(row=>row[1]===side):rows};
  }
  const combined=[...out.map(r=>({...r,side:'out'})),...incoming.map(r=>({...r,side:'in'}))];
  const rows=group(combined,x=>JSON.stringify([x.date,x.site,x.teamName,x.target])).map(([,lines])=>{
    const r=lines[0],left=lines.filter(x=>x.side==='out'),right=lines.filter(x=>x.side==='in');
    const a=total(left.map(x=>x.manDay)),b=total(right.map(x=>x.manDay));
    return [r.date,sites.find(s=>s.id===r.site)?.name||r.site,r.teamName,r.target,left.length?a:'미제출',right.length?b:'미제출',
      left.length&&right.length?total([a,-b]):'확인 필요',!left.length?'간 곳 누락':!right.length?'온 곳 누락':a===b?'일치':'차이',
      lines.map(x=>x.id).filter(Boolean).sort().join(', ')];
  });
  return {title:'내부지원 · 일자별 공수 대조',columns:['일자','현장','지원팀','상대팀','간 공수','온 공수','차이','판정','제출 근거'],
    rows:onlyDiff?rows.filter(r=>r[7]!=='일치'):rows,note:'파견 일보와 수신팀이 따로 제출한 가상 공수표를 비교했습니다. 제출 누락은 0공수로 간주하지 않습니다.'};
}
export function usageWeek(logs:Document[],now:number,failures:boolean):Sheet{
  const first=dayAt(now-6*86400000),start=Date.parse(first+'T00:00:00+09:00');
  const rows=logs.filter(x=>x.source==='server'&&x.feature==='ai-workspace'&&x.createdAt?.toMillis?.()>=start&&x.createdAt.toMillis()<=now);
  const errors=rows.filter(x=>x.status!=='success');
  const reason=(v:Document)=>v.status==='success'?'성공':/^(HTTP_\d{3}|NETWORK_ERROR|RESPONSE_READ_ERROR|TIMEOUT)$/.test(v.errorCode)?v.errorCode:'기타 실패';
  return {title:'본인 Gemini 사용량',note:first+' ~ '+dayAt(now)+' · '+rows.length+'회 중 실패 '+errors.length+'회 · 한국 시각',
    columns:['결과 유형','요청 수'],rows:group(failures?errors:rows,reason).map(([type,list])=>[type,list.length])};
}
export function roleMenu(menu:Document,leaderOnly:boolean):Sheet{
  const positions=getPositions(menu);
  const read=(name:string)=>{
    const found=positions.filter(x=>x.name===name);
    check(found.length===1,'활성 직책을 구분할 수 없습니다.');
    const options=menu['pos_'+found[0].id]?.menu;
    check(Array.isArray(options),'직책별 메뉴 설정이 필요합니다.');
    const paths=new Map<string,string>();
    const walk=(items:Document[])=>{for(const v of items){
      if(!v||v.hide||v.hidden||v.disabled||v.isActive===false||v.roles?.length)continue;
      if(typeof v.path==='string'&&v.path.startsWith('/'))paths.set(v.path,String(v.text||v.path));
      if(Array.isArray(v.sub))walk(v.sub);
    }};
    walk(options);return paths;
  };
  const a=read('팀장'),b=read('매니저');
  return {title:'팀장 · 매니저 메뉴 비교',columns:['메뉴','경로','볼 수 있는 직책'],note:'통합메뉴 설정의 표시 경로 기준입니다. 원장 조회나 편집 권한은 바꾸지 않습니다.',
    rows:Array.from(new Set([...a.keys(),...b.keys()])).sort().filter(k=>!leaderOnly||a.has(k)&&!b.has(k))
      .map(k=>[a.get(k)||b.get(k)!,k,a.has(k)?b.has(k)?'공통':'팀장':'매니저'])};
}

export function savedList(data:Document|undefined,month:string,latest:boolean,rerun:boolean):Sheet{
  const list=readSavedAnalyses(data).filter(i=>(rerun?i.plan.dataset==='dailyReports'&&i.plan.operation==='aggregate':monthAt(Date.parse(i.updatedAt))===month));
  const rows=latest?list.slice(0,1):list;
  if(rerun){
    const sheet:Sheet={title:'이번 달에 적용할 형식 선택',columns:['번호','이름','저장일','기존 기간','대상','집계 기준','상세','금액','형식','시트','이번 달 적용'],rows:[],choices:[],
      note:'목록 번호와 범위를 확인하세요. 한 달 전체 또는 전월 비교 양식만 새로 조회합니다. 이전 승인과 파일은 사용하지 않습니다.'};
    rows.forEach(({plan:p,name,updatedAt,id,revision},index)=>{
      const no=String(index+1),r=p.report,group=AI_GROUP_LABELS[p.groupBy];
      const scope=[...p.filters.map(f=>f.name+' ('+f.id+')'),p.status,p.missingAccount?'계좌 미등록':''].filter(Boolean).join(', ')||'허용 범위 전체';
      const detail=r.includeDetails?'상세 포함':'상세 제외',amount=r.includeAmount?'금액 포함':'금액 제외';
      const format={xlsx:'엑셀',pdf:'PDF',both:'엑셀과 PDF',none:'화면'}[r.format],split=r.splitByGroup?'그룹별':'통합';
      const allowed=canUseRollingMonth(p);
      sheet.rows.push([no,name,dayAt(Date.parse(updatedAt)),p.range.startDate+' ~ '+p.range.endDate,scope,group,detail,amount,r.format,split,
        allowed?(p.comparison?'전월 비교':'가능'):'기간 고정 · 월 전환 불가']);
      if(allowed)sheet.choices!.push({value:id+'@'+revision,label:[no+'번 '+name,scope,group,detail,amount,format,split,'이번 달로 다시 실행'].join(' · ')});
    });
    return sheet;
  }
  return {title:'내가 저장한 분석 조건',columns:['저장일','이름','대상 기간','형식','시트'],
    rows:rows.map(i=>[dayAt(Date.parse(i.updatedAt)),i.name,i.plan.range.startDate+' ~ '+i.plan.range.endDate,i.plan.report.format,i.plan.report.splitByGroup?'그룹별':'통합']),
    note:'마지막 저장일 기준입니다. 목록 조회로 원장을 실행하지 않습니다.',choices:[]};
}
async function read(tx:Tx,uid:string,g:Grant,q:Query,now:number){
  const {actor,menu,profile}=await readAgentPosition(uid,tx);
  if(!actor?.dev||!menu||!profile)return denied();
  const db=admin.firestore(),{month,kind,pick,part}=q;
  if(kind==='workerDays'){
    if(!g.routes.daily)return denied();
    const docs=await tx.get(db.collection('daily_reports').where('date','>=',month+'-01').where('date','<=',month+'-31').limit(501));
    check(docs.size<=500,'일보가 많아 한 달을 더 좁혀야 합니다.');
    return workerDays(docs.docs.filter(d=>isLabAttendance(d.id,d.data())).map(d=>({...d.data(),id:d.id})),pick,part==='duplicates');
  }
  if(kind==='externalSides'||kind==='internalMatch'){
    const internal=kind==='internalMatch',from=internal?'internalOut':'external',to=internal?'internalIn':'incoming';
    if(!g.routes[from]||!g.routes[to])return denied();
    const access=await context(tx,uid,now);
    if(!access.months.includes(month))return invalid('지원 원장이 있는 월을 선택하세요.');
    const lines=(direction:typeof from|typeof to)=>supportPreview(access,{direction,month,sites:[],team:'all',accounts:false}).sheets.flatMap(s=>s.rows);
    if(internal){
      const incoming=(await tx.get(lab().collection('receiving_submissions').doc(month))).data();
      check(incoming?.companyId==='home'&&incoming.month===month&&incoming.practice===practice&&
        Array.isArray(incoming.submissions)&&incoming.submissions.length<=300,'수신팀 제출 원장을 먼저 확인해 주세요.');
      const seen=new Set<string>();
      const received:SupportRow[]=incoming.submissions.map((e:Document)=>{
        const fromTeam=teams.find(t=>t.id===e.sender),toTeam=teams.find(t=>t.id===e.recipient);
        const date=month+'-'+String(e.day).padStart(2,'0');
        check(fromTeam&&toTeam&&fromTeam.id!==toTeam.id&&e.submittedBy===toTeam.id&&sites.some(s=>s.id===e.site)&&
          typeof e.id==='string'&&/^IN[0-9]+$/.test(e.id)&&!seen.has(e.id)&&Number.isInteger(e.day)&&e.day>=1&&e.day<=31&&
          new Date(date+'T00:00:00Z').toISOString().startsWith(date)&&Number.isFinite(e.units)&&e.units>0&&e.units<=3&&Math.round(e.units*1000)/1000===e.units);
        seen.add(e.id);
        return {id:e.id,site:e.site,date,teamName:fromTeam.name,target:toTeam.name,manDay:e.units,billingAmount:0,expense:0};
      });
      return supportSides(lines('internalOut'),received,true,pick,part==='differences');
    }
    return supportSides(lines(from),lines(to),false,pick,false,part);
  }
  if(kind==='savedList'||kind==='savedMonth'){
    requireFeature(actor,'save');
    if(!g.routes.daily)return denied();
    const d=await tx.get(db.doc('server_settings/ai_workspace/saved_analyses/'+uid));
    return savedList(d.data(),month,part==='latest',kind==='savedMonth');
  }
  if(kind==='weekUsage'){
    requireFeature(actor,'usage');
    const ref=db.collection('gemini_usage_logs').where('actorUid','==',uid).select('source','feature','createdAt','status','errorCode').limit(1001);
    const snapshot=await tx.get(ref);check(snapshot.size<=1000,'사용량 기록이 많아 기간을 확인할 수 없습니다.');
    return usageWeek(snapshot.docs.map(d=>d.data()),now,part==='failures');
  }
  if(!actor.manage||!hasMenu(menu['pos_'+actor.position.id]?.menu,'/admin/menu-manager'))return denied();
  return roleMenu(menu,part==='leaderOnly');
}
const refinements:Record<Kind,string[]>={workerDays:['duplicates'],externalSides:['incoming','outgoing'],internalMatch:['differences'],
  savedList:['latest'],savedMonth:[],weekUsage:['failures'],roleMenu:['leaderOnly']};
export async function inquiry(tx:Tx,uid:string,g:Grant,input:Record<string,unknown>,now:number){
  const db=admin.firestore(),root=db.doc('server_settings/ai_workspace').collection('agent_inquiries');
  const previous=input.previous;
  if(previous!==undefined&&(typeof previous!=='string'||!/^[-0-9a-f]{36}$/.test(previous)))return invalid();
  const ref=typeof previous==='string'?root.doc(previous):root.doc(randomUUID());
  const prior=previous?(await tx.get(ref)).data():undefined;
  if(previous&&(!prior||prior.uid!==uid||prior.scope!==g.scope||prior.expires<=now))return changed();
  const kind=input.kind as Kind;
  if(!kinds.includes(kind)||prior&&kind!==prior.query.kind)return invalid();
  const anchor=monthAt(now),month=prior?.query.month||input.month;
  const pick=input.pick??prior?.query.pick??'',part=input.part??prior?.query.part??'';
  if(typeof pick!=='string'||pick.length>120||typeof part!=='string'||part&&!refinements[kind].includes(part)||
    ![anchor,shift(anchor,-1),shift(anchor,-2)].includes(month)||input.month&&input.month!==month)return invalid();
  if(prior){
    const fresh=await read(tx,uid,g,prior.query,now);
    if(hash(fresh)!==prior.proof)return changed();
    // Both original directions are independently rechecked below. A ticket
    // for all teams can narrow to one member of that same verified set.
    if(prior.query.pick&&pick!==prior.query.pick)return invalid('이미 선택한 대상을 바꾸려면 새로 조회하세요.');
    const switchSide=kind==='externalSides'&&['outgoing','incoming'].includes(prior.query.part)&&
      ['outgoing','incoming'].includes(part)&&(!pick||fresh.rows.some(row=>row[0]===pick));
    if(prior.query.part&&part!==prior.query.part&&!switchSide)return invalid('기존 조건을 넓히려면 새로 조회하세요.');
    if(kind==='externalSides'&&prior.query.part&&hash(await read(tx,uid,g,{...prior.query,part:''},now))!==prior.bothProof)return changed();
    if(pick&&kind==='workerDays'&&!prior.query.pick&&!fresh.choices?.some(v=>v.value===pick))return invalid();
  }else if(pick&&kind==='workerDays')return invalid();
  if(pick&&!['workerDays','externalSides'].includes(kind))return invalid();
  const query:Query={kind,month,pick,part};
  const sheet=await read(tx,uid,g,query,now);
  if(sheet.rows.length>500||Buffer.byteLength(JSON.stringify(sheet))>400000)return invalid('결과가 많습니다. 조건을 좁혀 주세요.');
  const next=root.doc(randomUUID()),expires=now+300000;
  const bothProof=kind==='externalSides'&&part?hash(await read(tx,uid,g,{...query,part:''},now)):'';
  if(prior)tx.update(ref,{expires:0});
  tx.create(next,{uid,scope:g.scope,expires,query,bothProof,proof:hash(sheet),expireAt:admin.firestore.Timestamp.fromMillis(expires)});
  return {id:next.id,kind,month,sheet};
}
