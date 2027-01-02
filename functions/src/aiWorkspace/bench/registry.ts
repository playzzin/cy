import {build,Data,ids,pick,Row,table,Tasks} from './model';
const source=(_day:string,uid:string):Data=>({
  memberships:uid==='cy-agent-demo-dev'?[{id:uid,company:'home',team:'t1'}]:[],
  companies:[{id:'c1',name:'가상건설'},{id:'c2',name:'모의건설'}],
  sites:[{id:'s1',name:'안산 중앙 1공구',company:'c1',address:'가상로 10'},
    {id:'s2',name:'안산중앙 2공구',company:'c2',address:'가상로 20'},
    {id:'s3',name:'부천서부',company:'c2',address:'시험로 30'}],
  proposals:[{id:'p1',name:'안산중앙 1공구',company:'c1',address:'가상로 10'},
    {id:'p2',name:'안산중앙 3공구',company:'c1',address:'가상로 32'},
    {id:'p3',name:'부천동부',company:'c1',address:'시험로 70'}],
  cards:[{id:'card1',name:'가상건설',representative:'가상대표',address:'가상로 10',phone:'가상 내선 30',pair:'registration1'}],
  registrations:[{id:'registration1',name:'가상건설',representative:'가상대표',address:'가상로 12',phone:''}],
  teams:[{id:'t1',name:'1팀'},{id:'t2',name:'2팀'}],
  workers:[{id:'r1',name:'가상하나',team:'t1',proof:'D1',needed:'신분증,통장,위임장'},
    {id:'r2',name:'가상두리',team:'t1',proof:'D2',needed:'신분증,통장'},
    {id:'r3',name:'가상세라',team:'t1',proof:'D3',needed:'신분증,통장'},
    {id:'r4',name:'가상외부',team:'t2',proof:'D4',needed:'신분증,통장'}],
  submissions:[{id:'a',person:'r1',type:'신분증',proof:'D1',verified:1},{id:'b',person:'r1',type:'통장',proof:'D1',verified:1},
    {id:'c',person:'r3',type:'신분증',proof:'D3',verified:1},{id:'d',person:'r3',type:'통장',proof:'D3',verified:1}],
  evidence:[{id:'scan1',bundle:'B1',type:'신분증',name:'가상하나',verified:1},
    {id:'scan2',bundle:'B1',type:'통장',name:'가상하나',verified:1},
    {id:'scan3',bundle:'B2',type:'신분증',name:'가상두리',verified:1},
    {id:'scan4',bundle:'B2',type:'통장',name:'가상세라',verified:1},
    {id:'scan5',bundle:'B3',type:'신분증',name:'가상세라',verified:0}],
  candidates:[{id:'can1',name:'가상하나',proof:'D1',company:'c1',team:'t1'},
    {id:'can2',name:'가상하나',proof:'D5',company:'c1',team:'t1'}],
  requests:[]
});
const norm=(s:string|number)=>String(s??'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
const company=(d:Data,id:string|number)=>String(d.companies.find(c=>c.id===id)?.name||'미확인');
const stripLegal=(s:string)=>s.replace(/^(?:주식회사|\(주\))|(?:주식회사|\(주\))$/g,'');
function identity(d:Data,r:Row){
  const registered=d.companies.filter(c=>c.id===r.company);
  const vendor=registered.length===1?stripLegal(norm(registered[0].name)):'';
  const original=stripLegal(norm(r.name));
  // Only strip the company actually linked to this row.
  let name=original;
  if(vendor&&name.length>vendor.length){
    if(name.startsWith(vendor))name=name.slice(vendor.length);
    else if(name.endsWith(vendor))name=name.slice(0,-vendor.length);
  }
  name=name.replace(/^[-·:()]+|[-·:()]+$/g,'');
  const lot=name.match(/(?:제)?(\d+)공구$/)?.[1];
  return {vendor,name,lot,base:lot?name.replace(/(?:제)?\d+공구$/,''):name,address:norm(r.address)};
}
function compareSite(d:Data,a:Row,b:Row){
  const x=identity(d,a),y=identity(d,b),same=!!x.vendor&&a.company===b.company;
  const address=!!x.address&&x.address===y.address;
  const exact=!!x.name&&x.name===y.name,lotConflict=x.lot&&y.lot&&x.lot!==y.lot;
  const base=x.base.length>=2&&x.base===y.base;
  const prefix=x.base.length>=3&&y.base.length>=3&&(x.base.startsWith(y.base)||y.base.startsWith(x.base));
  const candidate=exact||base||prefix||address;
  const evidence=[same?'같은 회사':!x.vendor||!y.vendor?'회사 미확인':'다른 회사',
    exact?'정리한 이름 일치':base?'기본 현장명 일치':prefix?'현장명 일부 일치':'현장명 다름',
    address?'주소 일치':!x.address||!y.address?'주소 미확인':'주소 다름'];
  if(lotConflict)evidence.push('공구 다름 ('+x.lot+' / '+y.lot+')');
  return {candidate,same,duplicate:same&&!lotConflict&&(exact||address),why:evidence.join(' · ')};
}
const site=['site'],staff=['working'];
export const registry:Tasks={
  S025:build(site,source,({data:d,f,narrow})=>{
    const item=d.proposals.find(r=>r.id===f.source);
    const list=item?d.sites.map(r=>({r,match:compareSite(d,item,r)})).filter(({match})=>match.candidate&&(!narrow||match.same)):[];
    return table('유사 현장 검토',item?item.name+' · '+company(d,item.company)+' · '+item.address+' / 등록 회사명·띄어쓰기 정리 후 현장명, 주소와 공구를 대조합니다. 자동 병합 없음':'비교할 현장을 선택하세요.',
      '현장 ID|현장명|회사|주소|근거',list.map(({r,match})=>[r.id,r.name,company(d,r.company)+' ('+r.company+')',r.address,match.why]),
      [pick('source','조회할 현장',d.proposals)]);
  }),
  S026:build(site,source,({data:d,f,narrow})=>{
    if([d.cards,d.registrations].some(records=>records.some(r=>!r.id)||records.length!==new Set(records.map(r=>r.id)).size))
      return table('원본 구분 필요','명함과 사업자 자료의 식별자를 확인하세요. 중복 자료는 초안으로 사용하지 않습니다.','근거',[]);
    const a=d.cards.find(r=>r.id===f.source),b=d.registrations.find(r=>r.id===a?.pair);
    const controls=[pick('source','명함과 사업자 자료 묶음',d.cards)];
    const pairs=[['name','상호'],['representative','대표'],['address','주소'],['phone','연락처']];
    return table('거래처 등록안',a&&b?'명함 '+a.id+' · 사업자 자료 '+b.id+' · 값이 다른 항목은 출처를 선택해야 반영됩니다.':'등록안에 사용할 가상 판독 묶음을 선택하세요.',
      '항목|명함|사업자 자료|초안|선택 근거',a&&b?pairs.filter(([k])=>!narrow||a[k]!==b[k]).map(([k,n])=>{
        if(a[k]!==b[k])controls.push({key:k,title:n+' 기준',options:[['card','명함'],['registration','사업자 자료']]});
        const chosen=f[k]==='card'?a:f[k]==='registration'?b:undefined;
        const same=a[k]===b[k]&&!!a[k];
        return [n,a[k]||'없음',b[k]||'없음',same?a[k]:chosen?chosen[k]||'미기재':'확인 필요',
          same?a.id+' + '+b.id:chosen?.id||'미확정'];
      }):[],controls);
  }),
  S027:build(site,source,({data:d,f,narrow})=>{
    const owner=d.companies.find(r=>r.id===f.company),list=d.proposals.filter(r=>r.company===owner?.id);
    const additions:Row[]=[];
    for(const r of list)if(![...d.sites,...additions].some(s=>compareSite(d,s,r).duplicate))additions.push(r);
    const chosen=additions.filter(r=>ids(f.sites).includes(r.id));
    const plan=table('신규 현장 등록 검토',owner?owner.name+' · 선택 '+chosen.length+'건 · 신규 중복은 제외합니다.':'대상 회사를 선택하고 신규 현장을 체크하세요.',
      '후보 ID|회사|현장|주소|판정',(narrow?chosen:list).map(r=>[r.id,company(d,r.company),r.name,r.address,!additions.includes(r)?'중복 제외':chosen.includes(r)?'선택':'등록 가능']),
      [pick('company','회사',d.companies),pick('sites','등록할 현장',additions,'name',true)]);
    if(chosen.length)plan.change={table:'sites',rows:chosen.map(r=>({...r,id:'new-'+r.id})),description:owner!.name+' 아래 현장 '+chosen.length+'건 추가'};
    return plan;
  },true),
  S021:build(staff,source,({data:d,narrow,uid})=>{
    const links=d.memberships.filter(r=>r.id===uid&&r.company==='home');
    const team=links.length===1&&d.teams.find(r=>r.id===links[0].team);
    if(!team)return table('우리 팀 서류 누락','가상 소속팀을 먼저 확인하세요.','작업자',[]);
    const staff=d.workers.filter(r=>r.team===team.id);
    const rows=staff.map(r=>{
      const docs=d.submissions.filter(p=>p.person===r.id&&p.proof===r.proof&&p.verified===1);
      const missing=ids(String(r.needed)).filter(k=>!docs.some(p=>p.type===k));
      return [r.id,r.name,r.needed,docs.map(p=>p.type).join(', ')||'없음',missing.length,missing.join(', ')];
    }).filter(r=>narrow?r[4]===1:!!r[4]);
    return table('우리 팀 서류 누락','가상 DEV 소속 '+team.name+' '+staff.length+'명 대조 · 누락 '+rows.length+'명','ID|작업자|필요|제출|건수|누락',rows);
  }),
  S022:build(staff,source,({data:d,narrow})=>{
    const proofNames=new Map<string,Set<string|number>>();
    for(const row of d.evidence){
      if(!row.verified||!row.name||row.type!=='신분증')continue;
      const title=norm(row.name),sets=proofNames.get(title)||new Set();
      sets.add(row.bundle);proofNames.set(title,sets);
    }
    const rows=[...new Set(d.evidence.map(r=>r.bundle))].map(b=>{
      const list=d.evidence.filter(r=>r.bundle===b);
      const names=(k:string)=>list.filter(r=>r.type===k).map(r=>r.verified?r.name:'판독 불확실').join(', ')||'없음';
      const a=names('신분증'),c=names('통장');
      const issue=!b||list.some(r=>!r.id||d.evidence.filter(other=>other.id===r.id).length!==1)?'묶음·자료 번호 확인':
        list.some(r=>!r.verified||!norm(r.name))?'판독 불확실':
        list.length!==2||list.filter(r=>r.type==='통장').length!==1||list.filter(r=>r.type==='신분증').length!==1?'서류 종류·누락 확인':
        norm(a)!==norm(c)?'이름과 예금주 불일치':proofNames.get(norm(a))?.size!==1?'다른 묶음과 동명':'묶음 안의 표시 이름만 대조';
      return [b,a,c,list.map(r=>r.id).join(', '),issue==='묶음 안의 표시 이름만 대조'?'표시 이름 일치':'검토 필요',issue];
    });
    return table('신분증과 통장 대조','가상 서류의 묶음별 이름을 대조합니다. 동명이나 불확실한 서류는 자동 연결하지 않습니다.','묶음|신분증|통장|근거|결과|사유',
      rows.filter(r=>!narrow||r[4]==='검토 필요'));
  }),
  S023:build(staff,source,({data:d,f,narrow})=>{
    const selected=d.candidates.find(c=>c.id===f.person);
    const ok=(c:Row)=>c.proof&&!d.workers.some(w=>w.proof===c.proof)&&!d.requests.some(w=>w.proof===c.proof);
    const candidates=d.candidates.map((c,i)=>({...c,label:(i+1)+'번 '+c.name+' · '+c.proof}));
    const plan=table('신규 작업자 접수 검토','증빙 식별자가 같은 사람과 이미 접수한 사람은 제외합니다. 계정 생성과 최종 등록은 하지 않습니다.',
      '후보|이름|회사|팀|증빙 ID|판정',d.candidates.filter(r=>!narrow||r===selected).map(r=>[r.id,r.name,company(d,r.company),d.teams.find(t=>t.id===r.team)?.name||'미정',r.proof,ok(r)?'동명 별도 후보':'기존 또는 접수됨']),
      [pick('person','후보 선택',candidates,'label')]);
    if(selected&&ok(selected)&&d.companies.some(c=>c.id===selected.company)&&d.teams.some(t=>t.id===selected.team))
      plan.change={table:'requests',rows:[{...selected,id:'worker-'+selected.id,status:'검토 대기'}],description:selected.name+' · '+selected.proof+' 신규 접수 1건'};
    return plan;
  },true)
};
