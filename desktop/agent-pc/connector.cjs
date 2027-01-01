'use strict';
const {randomUUID}=require('node:crypto');
const {storage,ensure,nameOf}=require('./storage.cjs');
const documents=require('./documents.cjs');
const {draft,acceptLocal}=require('./delivery.cjs');
const programs=require('./programs.cjs');

const maxAge=180000;
const changed='원본이나 검토 조건이 바뀌었습니다. 저장·전달하지 않고 중단했습니다. 다시 조회하세요.';
const title={report:'문서 저장',folder:'새 폴더',copy:'파일 복사',move:'파일 이동',rename:'이름 변경',open:'앱 열기',send:'가상 발송'};
const programName={excel:'Excel 읽기 전용',pdf:'Edge PDF',explorer:'파일 탐색기',aside:'Aside ERP',browser:'브라우저 미리보기',
  verify:'Excel에서 읽기 전용으로 열어 전체와 현장별 공수·노무비·경비·합계를 원장과 대조한 뒤 자동으로 닫습니다.'};
const array=(items,allowed)=>{
  ensure(Array.isArray(items)&&new Set(items).size===items.length&&items.every(x=>allowed.includes(x)));
  return items;
};
const source=(f,access)=>ensure(f.proof&&access.report?.proof===f.proof,changed);
const visible=({id,name,folder,format,created,size,summary,label})=>({id,name,folder,format,created,size,summary,label});
const picked=(db,ids)=>{
  ensure(Array.isArray(ids)&&ids.length<=2&&ids.length===new Set(ids).size,'문서 한두 개를 선택하세요.');
  return ids.map(id=>{
    const f=db.files.find(v=>v.id===id);
    ensure(f,'목록을 새로 고친 뒤 대상을 선택하세요.');
    return f;
  });
};
function createConnector(root,{now=Date.now,tools=programs.tools,launch=programs.launch,readExcel=programs.readExcel}={}){
  let queue=Promise.resolve(),local;
  const jobs=new Map();
  async function handleOne(input,grant,refresh){
    const store=local||(local=await storage(root));
    const {db}=store;
    const home=()=>({folders:db.folders,files:db.files.map(visible).reverse(),tools:tools(),
      receipts:db.receipts.map(({hash,parts,...view})=>view),months:grant.months,root});
    const fresh=async filter=>{
      const latest=await refresh(filter);
      ensure(latest.revision===grant.revision,changed);
      return latest;
    };
    const checked=async f=>{
      const file=await store.read(f);
      source(f,await fresh(f.filter));
      return file;
    };
    for(const [id,j] of jobs)if(j.expires<=now())jobs.delete(id);
    if(input.action==='pcHome')return home();
    if(input.action==='pcRead'){
      const f=picked(db,[input.id])[0],file=await checked(f);
      return {file:visible(f),base64:file.bytes.toString('base64')};
    }
    if(['pcCheck','pcCancel','pcApprove'].includes(input.action)){
      const job=jobs.get(input.ticket);
      ensure(job&&job.revision===grant.revision,'검토 시간이 지났거나 권한이 변경됐습니다. 다시 요청하세요.');
      if(input.action==='pcCancel'){
        ensure(!job.started);jobs.delete(input.ticket);return {cancelled:true};
      }
      if(input.action==='pcCheck'||job.started){
        if(job.done)return {...home(),result:job.done};
        ensure(!job.started,'작업 결과가 확실하지 않습니다. 파일과 가상 수신함을 확인하세요.');
        return {pending:true};
      }
      ensure(input.confirmed===true);
      job.started=true;
      const {kind,name,viewer,files,views,report,names,forms,plan}=job;
      const requireFresh=()=>ensure(job.expires>now(),'승인 시간이 지났습니다. 다시 요청하세요.');
      const attachments=[];
      for(const f of files){
        const current=picked(db,[f.id])[0];
        ensure(current===f,changed);
        const {bytes,file}=await checked(f);
        attachments.push({...f,bytes,file});
      }
      const pickedFile=files[0];
      let note='',ids=[],receipts=[],next=[],preview='';
      if(kind==='report'){
        const items=[];
        for(const [i,format] of forms.entries()){
          const bytes=await (format==='xlsx'?documents.excel:documents.pdf)(report);
          items.push({data:{folder:name,name:names[i],format,filter:report.filter,proof:report.proof,
            summary:documents.summary(report),label:documents.label(report)},bytes});
        }
        source(report,await fresh(report.filter));requireFresh();
        const saved=await store.put(items);
        for(const f of saved)await store.read(f);
        ids=saved.map(f=>f.id);
        note='파일 '+ids.length+'개 저장 · 다시 읽어 전체 내용 일치';
        next=plan.targets;
        if(plan.viewer)preview=plan.viewer;
      }else if(kind==='folder'){
        await fresh();requireFresh();ensure(!db.folders.includes(name),'이미 만들어진 폴더입니다.');
        await store.folder(name,true);note=name+' 폴더 생성 완료';
      }else if(['move','copy','rename'].includes(kind)){
        const folder=kind==='rename'?pickedFile.folder:name;
        const data={...pickedFile,folder,name:names[0]};
        requireFresh();
        const saved=await store.put([{data,bytes:attachments[0].bytes}],kind==='copy'?null:pickedFile);
        ids=saved.map(f=>f.id);note=title[kind]+' 완료 · 내용 일치';
      }else if(kind==='open'){
        const target=viewer==='explorer'?await store.folder(name):attachments[0]?.file;
        await fresh();requireFresh();
        if(viewer==='verify'){
          const totals=await readExcel(target,pickedFile.hash);
          await store.read(pickedFile);
          const access=await fresh(pickedFile.filter);
          source(pickedFile,access);
          ensure(documents.excelTotalsMatch(access.report,totals),'Excel 시트와 원장이 일치하지 않습니다. 다시 생성해 주세요.');
          note='Excel 시트 '+totals.length+'개 일치 · '+documents.summary(access.report);
        }else{
          if(viewer==='browser')preview='browser';
          else await launch(viewer,target);
          note=programName[viewer]+(viewer==='browser'?' 준비 완료':viewer==='aside'?' PC 작업 연결 확인':' 실행 요청됨 · 창 표시 여부는 PC에서 확인하세요.');
        }
        ids=files.map(f=>f.id);
      }else if(kind==='send'){
        requireFresh();
        for(const view of views){
          const receipt=await acceptLocal(store,view,attachments,now());
          receipts.push(receipt.id);
        }
        note='가상 수신함 '+receipts.length+'건 확인 · 실제 발송 없음';
        ids=files.map(f=>f.id);
      }
      job.done={note,ids,receipts,next,preview};
      return {...home(),result:job.done};
    }
    ensure(input.action==='pcReview'||input.action==='pcPlan');
    const fromChat=input.action==='pcPlan',plan=fromChat?input.plan:input;
    const {kind,model=''}=plan;
    ensure(typeof kind==='string'&&(Object.hasOwn(title,kind)||kind==='find')&&(fromChat||!['report','find'].includes(kind)));
    const forms=array(plan.forms||[],['xlsx','pdf']),targets=array(plan.targets||[],['kakao','email']);
    let name=plan.name||'',viewer=plan.viewer||'';
    ensure(typeof viewer==='string'&&typeof name==='string'&&(!viewer||['browser','office','explorer','aside','verify'].includes(viewer)));
    ensure(!viewer||kind==='open'||kind==='report');
    if(kind==='find'){
      const query=name.toLowerCase();
      const matchFiles=db.files.filter(f=>(!forms.length||forms.includes(f.format))&&
        [f.name,f.folder].some(v=>v.toLowerCase().includes(query)));
      return {...home(),match:{query:name,model,ids:matchFiles.map(f=>f.id),folders:db.folders.filter(v=>!forms.length&&v.toLowerCase().includes(query))}};
    }
    ensure(jobs.size<48,'열려 있는 검토가 많습니다. 이전 검토를 닫아 주세요.');
    const files=kind==='folder'||kind==='report'||viewer==='aside'||viewer==='explorer'?[]:picked(db,input.ids);
    const first=files[0];
    let names=[],report,views=[],detail='',destination='';
    if(kind==='report'){
      name=nameOf(name||'정산');ensure(forms.length>0);
      report=(await fresh(plan.filter)).report;
      ensure(report?.proof&&report.count);
      const {month,team,sites}=report.filter;
      const stem='가상_'+month+'_외부지원_'+(team==='all'?'전체':team.slice(1)+'팀')+
        (sites.length?'_'+sites.map(id=>String.fromCharCode(64+Number(id.slice(1)))).join('')+'현장':'');
      names=await store.available(name,stem,forms);
      detail=documents.summary(report);destination=name;
    }else if(kind==='folder'){
      name=nameOf(name);ensure(!db.folders.includes(name),'같은 이름의 폴더가 이미 있습니다.');destination=name;
    }else if(kind==='open'){
      if(viewer==='explorer'){
        name=nameOf(name||'정산');ensure(db.folders.includes(name));destination=name;
      }else if(viewer!=='aside'){
        ensure(files.length===1,'열 파일 한 개를 선택하세요.');
        ensure(!forms.length||forms.length===1&&forms.includes(first.format),'선택한 파일과 요청한 형식이 다릅니다.');
        if(viewer==='office')viewer=first.format==='xlsx'?'excel':'pdf';
        ensure(viewer!=='browser'||first.format==='pdf','브라우저 미리보기는 PDF를 선택하세요.');
        ensure(viewer!=='verify'||first.format==='xlsx','Excel에서 대조할 엑셀 파일을 선택하세요.');
      }
      ensure(viewer==='browser'||tools().includes(viewer==='verify'?'excel':viewer),'앱에 연결할 수 없습니다. 파일 받기를 사용하세요.');
      detail=programName[viewer];
    }else if(kind==='send'){
      ensure(files.length&&targets.length,'전달할 파일을 먼저 선택하세요.');
      ensure(!forms.length||forms.every(k=>files.some(f=>f.format===k))&&files.every(f=>forms.includes(f.format)),
        '요청한 문서 형식과 선택한 파일을 맞춰 주세요.');
      views=targets.map(channel=>draft(channel,files));detail='미리 본 내용만 이 PC의 가상 수신함에 보관합니다.';
    }else{
      ensure(files.length===1,'관리할 파일 한 개를 선택하세요.');
      name=nameOf(name);
      if(kind==='rename'){
        destination=first.folder;names=[name+'.'+first.format];ensure(first.name!==names[0],'이름이 동일합니다.');
      }else{
        ensure(name!==first.folder||kind==='copy','현재 폴더와 같습니다.');
        destination=name;
        names=await store.available(name,first.name.slice(0,-first.format.length-1),[first.format]);
      }
    }
    for(const f of files)await checked(f);
    const ticket=randomUUID(),expires=now()+maxAge;
    const review={ticket,expires,kind,title:kind==='open'&&viewer==='verify'?'Excel 원장 대조':title[kind],detail,destination,names,model,
      files:files.map(visible),views,targets,viewer,folderNew:!!destination&&!db.folders.includes(destination)};
    jobs.set(ticket,{kind,plan,name,report,viewer,forms,files,views,names,expires,revision:grant.revision});
    return {...home(),review};
  }
  return {handle(input,grant,refresh){
    const next=queue.then(()=>handleOne(input,grant,refresh));
    queue=next.catch(()=>{});
    return next;
  }};
}
module.exports={createConnector};
