'use strict';
const $=q=>document.querySelector(q);
const input=$('textarea'), panel=$('#messages'), scroll=$('#scroll'), dialog=$('dialog');
let session='', runs=0, busy=false, lock=false, poll=0, lastChat='', oldFrame='';
const titles={ready:'대기 중',running:'조작 중',done:'응답 완료',asked:'확인 대기',stopped:'중단됨'};
const msg=(parent,kind,text,tag='div')=>{
  const el=document.createElement(tag);
  el.className=kind;
  el.textContent=text;
  parent.append(el);
  return el;
};
function warn(v=''){
  $('#warning').hidden=!v;
  $('#warning').textContent=v;
}
function inputs(){
  $('#reset').disabled=busy||lock;
  $('#submit').disabled=busy||lock||!session||!input.value.trim();
  $('#submit').hidden=busy;
  $('#stop').hidden=!busy;
  $('#stop').disabled=lock;
  for(const a of document.querySelectorAll('#result button'))a.disabled=busy||lock;
}
async function api(action,more={}){
  const response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({session,runs,...more})});
  if(action==='file'&&response.ok)return response.blob();
  const value=await response.json();
  if(!response.ok)throw Error(value.error||'연결 상태를 확인해 주세요.');
  return value;
}
function paint(s){
  if(s.session)session=s.session;
  runs=s.runs;
  busy=s.status==='running';
  $('#dot').className='dot on'+(busy?' running':'');
  $('#status').textContent=titles[s.status]||'확인 필요';
  $('#model').textContent=s.model;
  $('#working').hidden=!busy;
  $('#working').textContent=s.turn?'화면 확인 중 · '+s.turn+'번째 판단':'요청과 작업 범위를 확인하고 있습니다';
  inputs();
  if(s.frame&&s.frame!==oldFrame){
    oldFrame=s.frame;$('#frame').src=s.frame;$('#frame').hidden=false;
    $('#expand').disabled=false;
    if(dialog.open)$('#full').src=oldFrame;
  }
  $('#count').textContent=s.steps.length?s.steps.length+'단계':'';
  $('#steps').replaceChildren();
  if(!s.steps.length)msg($('#steps'),'',busy?'화면을 살펴보고 있어요':'작업 순서가 여기에 표시됩니다.','li');
  s.steps.forEach((v,i)=>msg($('#steps'),'',(i+1)+'  '+v,'li'));
  $('#steps').scrollTop=$('#steps').scrollHeight;
  const chat=JSON.stringify([s.messages,s.memos,s.file,s.draft,s.status]);
  if(lastChat!==chat){
    lastChat=chat;
    $('#intro').hidden=!!s.messages.length;
    panel.replaceChildren();
    for(const m of s.messages)msg(panel,m.role,m.text);
    const results=$('#result');
    results.replaceChildren();
    if(s.status==='done'&&s.file){
      const box=msg(results,'box',s.file);
      const button=msg(box,'solid','엑셀 내려받기','button');
      button.onclick=async()=>{
        if(lock||busy)return;
        lock=true;inputs();
        try{
          const blob=await api('file');
          const a=document.createElement('a');
          a.href=URL.createObjectURL(blob); a.download=s.file;a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        }catch(e){warn(e.message)}finally{lock=false;inputs()}
      };
    }
    if(s.status==='done'&&s.draft){
      const box=msg(results,'box','저장 전 확인\n'+s.draft.title+'\n'+s.draft.body);
      const button=msg(box,'solid','이 대화에만 저장','button');
      button.onclick=()=>send('approve',{key:s.draft.key});
    }
    $('#memos').replaceChildren();
    if(s.memos?.length){
      const note=msg($('#memos'),'box','');
      const details=msg(note,'','','details');
      msg(details,'','저장한 메모 '+s.memos.length+'건 · 최근 접수 '+s.memos.at(-1).id,'summary');
      for(const m of s.memos)msg(details,'',m.title+' · '+m.id+'\n'+m.body,'p');
    }
    scroll.scrollTop=scroll.scrollHeight;
  }
}
let revision=0;
async function check(id){
  if(id!==revision||!busy)return;
  try{
    const s=await api('state');
    if(id!==revision)return;
    paint(s);
    warn();
  }catch{if(id===revision)warn('연결을 확인하고 있습니다. 요청을 반복하지 마세요.')}
  if(id===revision&&busy)poll=setTimeout(()=>check(id),550);
}
async function send(action,data){
  if(lock||busy&&action!=='stop')return;
  clearTimeout(poll);
  const ticket=++revision;
  lock=true;inputs();warn();
  try{
    const s=await api(action,data);
    if(action==='ask'||action==='start')input.value='';
    paint(s);
  }catch(e){
    warn(e.message);
    if(action==='ask'||action==='stop'){
      try{paint(await api('state'))}catch{busy=false}
    }
  }finally{
    lock=false;inputs();
    if(busy)poll=setTimeout(()=>check(ticket),300);
  }
}
for(const b of document.querySelectorAll('.samples button'))b.onclick=()=>{
  input.value=b.textContent;input.focus();inputs();
};
$('#reset').onclick=()=>{
  if(!runs||window.confirm('지금 대화의 가상 메모와 파일도 함께 닫을까요?'))send('start');
};
$('#stop').onclick=()=>send('stop');
$('#expand').onclick=()=>{$('#full').src=oldFrame;dialog.showModal()};
$('#close').onclick=()=>dialog.close();
$('form').onsubmit=e=>{
  e.preventDefault();
  if(input.value.trim()&&!busy&&!lock&&session)send('ask',{question:input.value.trim()});
};
input.oninput=inputs;
input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.shiftKey){
    e.preventDefault();$('form').requestSubmit();
  }
};
window.addEventListener('pagehide',e=>{
  if(session&&!e.persisted)fetch('/api/close',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session}),keepalive:true}).catch(()=>{});
});
send('start');
