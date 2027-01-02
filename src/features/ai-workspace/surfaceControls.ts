import {flushSync} from 'react-dom';
import type {Trip} from './driveState';
import {sourceMap} from './menuSourceMap';

export type Cell=HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement;
export type Entry={label:string;value:string};
type Control={label:string;el:Cell};
export type Editor={root:HTMLElement;submit:HTMLButtonElement;fields:Control[];key:string};
const text=(value:string|null|undefined)=>(value||'').normalize('NFKC').replace(/\s+/g,'').trim();
const forbidden=/계좌|주민|암호|비밀번호|급여|이메일|전화|휴대폰|서명|도장|연락처|은행|카드번호|인증|직책|권한|토큰|검색|필터|아이디|password|secret|token|email|rrn|phone/i;
const outside='[inert],[hidden],[aria-hidden=true],[aria-disabled=true],.ai-workspace,.cy-screen-panel,.cy-surface,.cy-drive-editor,[contenteditable=true]';
const eligible=(el:HTMLElement)=>{
  if(!el.isConnected||el.closest(outside)||el.matches(':disabled')||!el.getClientRects().length)return false;
  for(let p:HTMLElement|null=el;p&&p!==document.body;p=p.parentElement){
    const css=getComputedStyle(p);
    if(css.display==='none'||css.visibility==='hidden'||css.opacity==='0'||css.pointerEvents==='none')return false;
  }
  return true;
};
const marker='[data-cy-editor],form,[data-material-row],dialog[open],[role=dialog],[aria-modal=true]';
const empty=(v:string)=>!v.trim();
const allowedType=/^(text|number|date|month|time|textarea|select-one)$/;
const controls=(root:HTMLElement)=>Array.from(root.querySelectorAll<Cell>('input,textarea,select'));
export function caption(el:Cell,labels:string[]){
  if(!allowedType.test(el.type)||!eligible(el)||el.matches('[readonly],[multiple],[autocomplete*="password"]'))return '';
  const candidates=[el.dataset.cyField,el.getAttribute('aria-label'),el.labels?.[0]?.textContent];
  let p=el.parentElement;
  for(let i=0;p&&i<2;i++,p=p.parentElement){
    if(controls(p).length!==1)break;
    const l=p.querySelector(':scope>label,:scope>dt,:scope>span:first-child');
    candidates.push(l?.textContent);
  }
  candidates.push(el.getAttribute('placeholder'));
  if(forbidden.test([el.name,el.id,...candidates].join(' ')))return '';
  for(const raw of candidates){
    const name=text(raw).replace(/[*:：]/g,'').replace(/\((필수|선택|원|호수|선택사항)\)$/,'').replace(/입력(하세요|해주세요)?$/,'');
    if(labels.includes(name))return name;
  }
  return '';
}
const normalize=(s:string)=>s.trim().normalize('NFKC');
const openLabels=new Set(['자재등록','직원등록','대상자등록','신규숙소등록','차량신규등록','행추가','담당자직접추가','현장등록','회사등록','근로자등록','팀등록']);
const saveLabel=/^(?:저장|저장하기|등록|등록하기|신규등록|등록완료|기록등록|수정저장|수정완료|변경사항저장|현장등록완료|신청내용저장|작성완료)$/;
const cleanButton=(b:HTMLButtonElement)=>eligible(b)&&!b.hasAttribute('formaction')&&
  !b.hasAttribute('formtarget')&&!/삭제|일괄|초기화|승인|인증|전송|발행|반영|확정|업로드|메일|신청|제출|송금|발송|외부|서명|결재|해제|복사/.test(text(b.textContent)+text(b.title)+text(b.getAttribute('aria-label')));
const targetOf=(trip:Trip)=>trip.surface!.slots[trip.surface!.target]||'';
export function openControl(trip:Trip){
  const root=document.getElementById('main-content');
  if(!root)return;
  const edit=trip.mode==='edit',target=targetOf(trip);
  if(edit&&target&&trip.path==='/materials/master'){
    // Both responsive tables are mounted. Reveal only the group containing
    // the requested identifier, then resolve against visible rows only.
    for(const group of Array.from(root.querySelectorAll<HTMLDetailsElement>('details.material-master-additional:not([open])'))){
      if(eligible(group)&&Array.from(group.querySelectorAll('[data-inline-trigger="spec"],[data-inline-trigger="itemName"]'))
        .some(el=>normalize(el.textContent||'')===target))group.open=true;
    }
  }
  const list=Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(b=>
    !b.closest('form,dialog,[aria-modal=true]')&&cleanButton(b)&&(!b.form||b.type==='button'));
  if(!edit){
    const marked=list.filter(b=>b.dataset.cyOpen==='add');
    const allowed=sourceMap[trip.path]?.add||[];
    const buttons=marked.length?marked:list.filter(b=>{
      const label=text(b.textContent);
      return openLabels.has(label)&&allowed.includes(label)&&(!['팀등록','회사등록','근로자등록','현장등록'].includes(label)||
        text(trip.surface?.q).includes(label));
    });
    if(buttons.length===1)return buttons[0];
    return;
  }
  if(!target)return;
  const matches=list.filter(b=>{
    if(b.dataset.cyEdit)return normalize(b.dataset.cyEdit)===target;
    if(b.hasAttribute('data-inline-trigger'))return ['spec','itemName'].includes(b.dataset.inlineTrigger!)&&normalize(b.textContent||'')===target;
    if(b.closest('[data-material-row]'))return false;
    if(!['수정','편집','정보수정'].includes(text(b.textContent)||text(b.title)||text(b.getAttribute('aria-label'))))return false;
    const row=b.closest('tr,[role=row],li,[data-cy-row]');
    return row&&Array.from(row.querySelectorAll('td,span,strong,[role=cell]')).some(e=>eligible(e as HTMLElement)&&normalize(e.textContent||'')===target);
  });
  if(matches.length===1)return matches[0];
}
function findSave(root:HTMLElement){
  if(root instanceof HTMLFormElement){
    if(root.hasAttribute('action')||root.hasAttribute('target')||root.querySelector('input[type=password]'))return;
  }
  const dialog=root.matches('dialog[open],[role=dialog],[aria-modal=true]')&&!root.querySelector('form,input[type=password]');
  const all=Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(b=>b.closest(marker)===root&&
    (b.dataset.cySubmit==='true'||(b.type==='submit'&&b.form===root)||root.hasAttribute('data-material-row')||(dialog&&!b.form))&&
    saveLabel.test(text(b.textContent))&&cleanButton(b));
  return all.length===1?all[0]:undefined;
}
function fieldsOf(root:HTMLElement,trip:Trip){
  const all=controls(root).filter(el=>el.closest(marker)===root&&!el.closest('[role=grid],.handsontable,.ag-root')&&
    (!el.form||el.form===root)&&(!el.closest('table')||!!el.dataset.cyField||!!el.dataset.inlineField));
  const staged=all.map(el=>({el,label:caption(el,trip.captions!)})).filter(c=>!!c.label);
  return staged.filter(c=>staged.filter(d=>d.label===c.label).length===1);
}
// A model never chooses an element, an opener selector, or a submit button.
// Only a single live, scoped editor with its own ordinary save can be staged.
export function editors(trip:Trip,opened=false){
  const list:Editor[]=[];
  for(const root of Array.from(document.querySelectorAll<HTMLElement>(marker))){
    if(root.hasAttribute('data-material-row')&&(trip.mode!=='edit'||!root.querySelector('[data-inline-field]')))continue;
    if(!root.closest('#main-content,[role=dialog],[aria-modal=true],dialog[open],[data-cy-editor]')||!eligible(root))continue;
    const name=root.dataset.cyEditor;
    if(name&&name!==trip.mode)continue;
    if(!name&&!sourceMap[trip.path]?.[trip.mode==='edit'?'edit':'add'])continue;
    const submit=findSave(root);
    if(!submit)continue;
    const fields=fieldsOf(root,trip);
    if(!fields.length)continue;
    const target=targetOf(trip);
    if(target&&!fields.some(f=>normalize(f.el.value)===target||(f.el instanceof HTMLSelectElement&&
      normalize(f.el.selectedOptions[0]?.textContent||'')===target)))continue;
    if(!target&&!name&&!opened&&!/등록/.test(text(submit.textContent)))continue;
    list.push({root,submit,fields,key:root.dataset.materialRow||root.dataset.cyRecord||''});
  }
  return list;
}
const error=(msg='화면이나 검토한 값이 바뀌었습니다. 저장하지 않고 멈췄습니다.'):never=>{throw Error(msg);};
function actualValue(el:Cell,value:string){
  const clean=normalize(value);
  if(!clean||clean.length>180||Array.from(clean).some(char=>char.charCodeAt(0)<32)||/^[=+@-]|[\u007f-\u009f\u200b-\u200f\u202a-\u202e<>@\x60{}]|(?:\d[\s.-]*){9}|계좌번호|주민번호|비밀번호|https?:|www\./i.test(clean))
    return error('개인정보나 수식 없이 입력값을 확인해 주세요.');
  if(el instanceof HTMLSelectElement){
    const items=Array.from(el.options).filter(o=>!o.disabled&&text(o.textContent)===text(clean));
    if(items.length!==1||empty(items[0].value)||/등록|추가|생성|삭제|해지|승인|확정/.test(clean))return error('목록에 있는 값 한 개를 정확히 지정하세요.');
    return items[0].value;
  }
  if(el.maxLength>0&&clean.length>el.maxLength)return error('입력할 수 있는 길이를 넘었습니다.');
  if(el.dataset.cyMoney){
    if(!/^(?:[1-9]\d{0,7}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(clean))return error('금액은 원 단위의 양수로 입력하세요.');
    return Number(clean.replace(/,/g,'')).toLocaleString('ko-KR');
  }
  if(el.type==='number'&&!/^\d+(?:\.\d+)?$/.test(clean))return error('숫자 입력값을 확인하세요.');
  return clean;
}
function setValue(el:Cell,value:string){
  const proto=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);
  if(el.value!==value)error('원본 양식에서 받을 수 없는 값입니다.');
}
export async function proofHash(data:string){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export function stage(editor:Editor,trip:Trip,entries:Entry[]){
  const {root,submit,fields,key}=editor;
  const {cyScope:scope,cySummary:summary}=root.dataset;
  const values=entries.map(({label,value})=>{
    const cell=fields.find(c=>c.label===label);
    if(!cell||!trip.surface?.slots.includes(value))return error();
    const {el}=cell;
    if(trip.mode==='add'&&el.value.trim()&&!(el instanceof HTMLSelectElement)&&
      !['EA','0'].includes(el.value)&&el.value!==value&&el.type!=='date'&&el.type!=='month')return error('작성 중인 값은 덮어쓰지 않습니다. 새 양식을 열어 주세요.');
    const beforeLabel=el instanceof HTMLSelectElement?el.selectedOptions[0]?.textContent:el.value;
    return {label,el,before:el.value,beforeLabel,after:actualValue(el,value)};
  });
  if(!entries.length||new Set(values.map(f=>f.el)).size!==values.length)return error();
  const keys=controls(root);
  const untouched=keys.filter(el=>!values.some(v=>v.el===el)).map(el=>[el,el.value,el instanceof HTMLInputElement&&el.checked] as const);
  const reset=()=>{
    for(const v of values){
      if(v.el.isConnected&&v.el.value===v.after){
        try{setValue(v.el,v.before);}catch{ /* An option may have disappeared with its source. */ }
      }
      v.el.removeAttribute('data-cy-preview');
    }
  };
  let active=true;
  const cancel=()=>{if(active){active=false;reset();}};
  const check=()=>{
    const now=controls(root);
    if(!active||!eligible(root)||submit!==findSave(root)||now.length!==keys.length||keys.some((e,i)=>now[i]!==e)||
      root.matches('[data-cy-manual]')||root.querySelector('[data-cy-manual]')||
      (root.dataset.materialRow||root.dataset.cyRecord||'')!==key||root.dataset.cyScope!==scope||root.dataset.cySummary!==summary||
      untouched.some(([e,v,c])=>e.value!==v||(e instanceof HTMLInputElement&&e.checked)!==c)||
      values.some(v=>caption(v.el,trip.captions!)!==v.label||v.after!==v.el.value))error();
  };
  // Paint actual inputs without dispatching change, blur or submit. React's
  // original state and any auto-save handler stay untouched until approval.
  const paint=(next:string[])=>{
    const previous=values.map(v=>v.after);
    for(const [i,v] of values.entries()){
      const old=v.el.value;
      try{setValue(v.el,next[i]);}
      catch(e){
        setValue(v.el,old);
        for(let j=0;j<i;j++)setValue(values[j].el,previous[j]);
        throw e;
      }
      v.el.dataset.cyPreview='true';
    }
    for(const [i,v] of values.entries())v.after=next[i];
  };
  try{paint(values.map(v=>v.after));check();}catch(e){cancel();throw e;}
  const preview=(updated:Entry[])=>{
    check();
    const next=values.map((v,i)=>v.label===updated[i]?.label?actualValue(v.el,updated[i].value):error());
    paint(next);
    check();
  };
  const proof=async()=>{
    check();
    if(values.every(v=>v.after===v.before))return error('변경할 값이 없습니다.');
    if(controls(root).some(el=>el.willValidate&&!el.validity.valid))return error('원본 화면의 필수 항목과 입력 형식을 확인하세요.');
    const data=JSON.stringify([trip.id,trip.ticket,trip.path,trip.mode,key,text(submit.textContent),scope,summary,
      values.map(v=>[v.label,v.before,v.after,v.el instanceof HTMLSelectElement?v.el.selectedOptions[0]?.textContent:'']),
      untouched.map(([,v,c])=>[v,c])]);
    return proofHash(data);
  };
  const commit=(guard:()=>void)=>{
    guard();check();
    // Keep the approved values and exact button fixed across controlled
    // component rerenders. Abort on any change, never submit a second time.
    active=false;
    reset();
    for(const {el,after} of values){
      guard();
      if(!root.contains(el)||!eligible(el))return error();
      if(el.value!==after){
        setValue(el,after);
        flushSync(()=>el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true})));
      }
    }
    active=true;
    try{guard();check();}finally{active=false;}
    submit.click();
  };
  return {values,preview,proof,check,commit,cancel,summary};
}
