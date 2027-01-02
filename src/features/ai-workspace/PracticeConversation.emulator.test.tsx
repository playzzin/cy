import React from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {ChildProcess,fork} from 'child_process';
import * as xlsx from 'xlsx';
import {AiWorkspace} from './AiWorkspace';
import type {WorkspaceClient} from './service';
import {hubRequest} from './workHubModel';
import {practiceExamples} from './practiceExamples';
import type {Review} from './benchRequest';
import type {Inquiry} from './inquiry';

// Run with node scripts/test-agent-chat-work.cjs --conversation.
// Replace only the network transport and lab mode flags. The actual React
// entry point issues all job IDs, source choices, predicates and tickets.
jest.mock('./operations',()=>({...jest.requireActual('./operations'),isLab:true}));
jest.mock('./driveState',()=>({...jest.requireActual('./driveState'),driveLab:true}));
jest.mock('./workHubModel',()=>({...jest.requireActual('./workHubModel'),hubRequest:jest.fn()}));

type Payload={action:string;previous?:string;refine?:boolean;[key:string]:unknown};
type Result=Review & Inquiry & {base64:string;fileName:string;verifiedId:string;result:{id:string;totals:{amount:number}}};
type Exchange={input:Payload;output:Result};
let worker:ChildProcess;
let sequence=0;
const pending=new Map<number,{resolve:(v:Result)=>void;reject:(e:Error)=>void}>();
const exchanges:Exchange[]=[];
const problems:string[]=[];
const request=async(input:Payload)=>{
  const n=++sequence;
  try{
    const output=await new Promise<Result>((resolve,reject)=>{
      pending.set(n,{resolve,reject});
      worker.send({n,input});
    });
    if(input.action!=='list')exchanges.push({input,output});
    return output;
  }catch(e){
    problems.push(input.action+' '+String(e));
    throw e;
  }
};
const client={
  runSaved:(id:string,revision:number,thisMonth:boolean)=>request({action:'saved-run',id,revision,thisMonth}),
  exportFile:(resultId:string,format:string,delivery:boolean)=>request({action:'export',resultId,format,delivery}),
  verifyDelivery:(resultId:string)=>request({action:'verify-delivery',resultId})
} as unknown as WorkspaceClient;

const control=()=>screen.queryByLabelText<HTMLTextAreaElement>('업무 요청');
const pilot=()=>screen.queryByLabelText('Gemini 자율 실행');
const section=()=>screen.queryByLabelText('출역표 검토')||screen.queryByLabelText('조회 월 선택')||
  screen.queryByLabelText(exchanges.at(-1)?.output?.plan?.title||exchanges.at(-1)?.output?.sheet?.title||'대조 결과',{selector:'section'});
const show=(v:string|number)=>typeof v==='number'?v.toLocaleString('ko-KR'):v;
const last=()=>exchanges[exchanges.length-1]?.output;
const rows=()=>within(section()!).queryAllByRole('row').slice(1).map(tr=>within(tr).queryAllByRole('cell').map(td=>td.textContent||''));
async function idle(){
  await waitFor(()=>{
    if(!control())throw Error('No composer');
    if(control()?.disabled||pending.size||pilot()||
      section()?.textContent?.includes('권한과 파일 내용을 확인하고 있습니다.'))throw Error('Waiting for chat');
  },{timeout:35000,onTimeout:e=>Error(e.message+' '+problems.join(' '))});
  const alerts=screen.queryAllByRole('alert').map(e=>e.textContent);
  expect([...problems,...alerts]).toEqual([]);
}
async function ask(value:string){
  const box=control()!;
  expect(box).toBeEnabled();
  fireEvent.change(box,{target:{value}});
  fireEvent.keyDown(box,{key:'Enter'});
  await idle();
}
async function button(pattern:RegExp,root?:HTMLElement){
  const match=(root?within(root):screen).queryAllByRole('button',{name:pattern});
  expect(match.map(m=>m.textContent)).toHaveLength(1);
  expect(match[0]).toBeEnabled();
  fireEvent.click(match[0]);
  await idle();
}
const sheet=()=>last().sheet;
const current=()=>section()?.textContent||'';
const formatted=()=>sheet().rows.map(row=>row.map(show));
const files:Blob[]=[];
const pdfText:string[][]=[];
async function getExcel(){
  const blob=files[files.length-1];
  const bytes=await new Promise<ArrayBuffer>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result as ArrayBuffer);
    reader.onerror=()=>reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
  const book=xlsx.read(bytes,{type:'array'});
  return xlsx.utils.sheet_to_json<(string|number)[]>(book.Sheets[book.SheetNames[0]],{header:1});
}

async function inquire(id:string,next:string){
  if(['S010','S041','S043'].includes(id)){
    expect(current()).toContain('어느 달');
    expect(exchanges).toHaveLength(0);
    await ask('지난달');
    expect(last().month).toBe('2026-12');
  }
  if(id==='S010'){
    await button(/가상대화/,section()!);
    expect(rows()).toHaveLength(3);
  }
  if(id==='S003'){
    await button(/최근 8월/,section()!);
    await ask(next);
    const queries=exchanges.filter(r=>r.input.action==='saved-run');
    expect(queries).toHaveLength(2);
    expect(queries[0].input).toEqual(queries[1].input);
    expect(queries[0].output.result.id).not.toBe(queries[1].output.result.id);
    expect(pdfText).toHaveLength(queries.length);
    for(const [index,{output:{result}}] of queries.entries()){
      expect(result.totals.amount).toBeGreaterThanOrEqual(320000);
      const printed=exchanges.filter(e=>e.input.action==='export'&&e.output.verifiedId===result.id);
      expect(printed.map(e=>e.input.format)).toEqual(['xlsx','pdf']);
      const report=xlsx.read(printed[0].output.base64,{type:'base64'});
      expect(report.Sheets['요약'].B5.v).toBe(result.totals.amount);
      expect(report.SheetNames).toContain('A현장');
      expect(pdfText[index].join('')).toContain('일보산출액'+show(result.totals.amount)+'원');
    }
    expect(document.body.textContent).toContain('엑셀');
    return;
  }
  const parent=last();
  expect(parent.id).toBeTruthy();
  await ask(next);
  expect(exchanges[exchanges.length-1].input.previous).toBe(parent.id);
  expect(last().kind).toBe(parent.kind);
  const body=rows();
  if(id!=='S001')expect(body).toEqual(formatted());
  switch(id){
    case 'S010':expect(body.map(r=>r[2]).sort()).toEqual(['test-a','test-b']);break;
    case 'S041':
      expect(body.map(r=>r[6])).toEqual(['690,000','214,000']);
      await ask('그중 1팀이 받은 것만 보여 주세요');
      expect(rows().map(r=>r[6])).toEqual(['214,000']);
      await ask('간 곳만 보여 주세요');
      expect(rows().map(r=>r[6])).toEqual(['690,000']);break;
    case 'S043':
      expect(body.map(r=>r[7]).sort()).toEqual(['차이','간 곳 누락','온 곳 누락'].sort());
      expect(body.find(r=>r[7]==='차이')?.[6]).toBe('0.5');break;
    case 'S001':
      expect(parent.sheet.rows).toHaveLength(2);
      expect(body.map(r=>r[1])).toEqual(['최근 8월']);
      expect(exchanges.every(e=>e.input.action==='agentInquiry')).toBe(true);break;
    case 'S093':expect(body.some(r=>r[0]==='HTTP_429')).toBe(true);break;
    case 'S089':expect(body).toEqual([['가상 팀장 전용','/lab/only-leader','팀장']]);expect(body).toEqual(parent.sheet.rows.filter(r=>r[2]==='팀장').map(r=>r.map(show)));break;
    default:throw Error('Missing assertion '+id);
  }
}
async function workbook(id:string,next:string){
  expect(current()).toContain('출역표 검토');
  if(id==='S081'){
    const all=within(section()!).getAllByText(/· (필수|선택)/).length;
    await ask(next);
    const required=within(section()!).getAllByText(/· (필수|선택)/).length;
    expect(required).toBeGreaterThan(0);
    expect(required).toBeLessThan(all);
    await button(/^일보 양식 받기$/);
    expect((await getExcel())[0].length).toBeGreaterThanOrEqual(required);
    return;
  }
  await button(/가상 출역표로 연습/);
  expect(current()).toContain('가상 출역표.xlsx');
  if(id==='S082')expect(within(section()!).getAllByRole('combobox')).toHaveLength(27);
  await ask(next);
  expect(current()).toContain('가상 출역표.xlsx');
  if(id==='S082'){
    const unresolved=within(section()!).queryAllByRole('combobox');
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0]).toHaveAccessibleName(/산출금.*확인 필요/);
    const amount=within(unresolved[0]).getByRole<HTMLOptionElement>('option',{name:/^금액/});
    fireEvent.change(unresolved[0],{target:{value:amount.value}});
    expect(current()).toContain('미결 열이 없습니다');
    expect(current()).toContain('정상 2행');
  }else if(id==='S084'){
    expect(current()).toContain('누락 1행');
    await button(/누락 행만 엑셀 받기/);
    const book=await getExcel();
    expect(book).toHaveLength(2);
    expect(book[1].map(String)).toContain('4');
  }else{
    expect(current()).toContain('일보 초안 1건');
    expect(current()).not.toContain('오류 행 엑셀 받기');
    expect(within(section()!).getAllByText(/· 1행 · .*공수/)).toHaveLength(1);
  }
}


// Choose by the text on the rendered control. Opaque source IDs come from the
// selected DOM option. The string Sxxx below is used only to assert the result
// and to choose the human input sequence, never as a request payload.
async function choose(label:string,text:RegExp){
  const field=within(section()!).getByRole<HTMLSelectElement>('combobox',{name:label});
  const item=Array.from(field.options).filter(o=>text.test(o.text));
  expect(item.map(el=>el.text)).toHaveLength(1);
  expect(field).toBeEnabled();
  fireEvent.change(field,{target:{value:item[0].value}});
  await idle();
}
async function typeField(label:string,value:string){
  const box=within(section()!).getByRole('textbox',{name:new RegExp('^'+label)});
  expect(box).toBeEnabled();
  fireEvent.change(box!,{target:{value}});
  await button(/^조건 적용$/,section()!);
}
async function tick(label:RegExp){
  const input=within(section()!).getByRole('checkbox',{name:label});
  expect(input).toBeEnabled();
  fireEvent.click(input);
  await idle();
}
async function beforeFollow(id:string){
  switch(id){
    case 'S025':await choose('조회할 현장',/안산중앙 1공구/);break;
    case 'S026':case 'S022':{
      const [link]=within(section()!).getAllByRole<HTMLAnchorElement>('link',{name:/받기/});
      const bytes=Uint8Array.from(atob(link.href.split(',')[1]),c=>c.charCodeAt(0));
      fireEvent.change(screen.getByLabelText('연습 PNG 선택'),{target:{files:[{name:'연습.png',size:bytes.length,arrayBuffer:async()=>bytes.buffer}]}});
      await screen.findByAltText(/원본 · 아래 표/);
      await idle();
      break;
    }
    case 'S027':
      await choose('회사',/^가상건설$/);
      await tick(/안산중앙 3공구/);
      await tick(/부천동부/);break;
    case 'S017':await choose('날짜와 지역',/A현장/);break;
    case 'S014':await choose('지원팀',/가상지원팀/);break;
    case 'S019':await choose('현장',/^A현장$/);break;
    case 'S028':await choose('마감 예정 현장',/A현장/);break;
    case 'S035':
      await choose('차량',/가상차량 A/);
      await choose('적용 시작 월',/2027-01/);
      await typeField('새 월 금액','520100');break;
    case 'S048':await choose('팀',/^1팀$/);break;
    case 'S047':
      await choose('확정 팀',/^1팀$/);
      await typeField('새 메모','가상 검수');break;
    case 'S024':case 'S091':await choose('신청 선택',/가상두리/);break;
    case 'S074':await choose('미완료 메모',/공제 항목 확인/);break;
    case 'S075':await choose('반려 근거',/R0/);break;
    case 'S040':
      for(let i=0;i<4;i++)await tick(new RegExp('출고 '+i+' ·'));
      break;
    case 'S065':
      await choose('원본 견적',/A현장/);
      await choose('변경할 품목',/발판/);break;
    case 'S067':
      await choose('견적 선택',/A현장/);
      await typeField('새 공급자명','가상 변경회사');break;
    case 'S063':
      await choose('대상 매출',/^거래처 A · X1$/);
      await typeField('새 메모','실습 메모');break;
    case 'S096':await choose('장애 유형',/첨부 누락/);break;
    case 'S097':await choose('설계도와 판본',/3판/);break;
    case 'S098':await choose('메뉴별 시험',/확정 현장/);break;
  }
}
async function afterFollow(id:string){
  switch(id){
    case 'S026':await choose('주소 기준',/사업자 자료/);break;
    case 'S019':await typeField('필요 인원','7');break;
    case 'S032':await choose('검토함에서 열 전표',/전표 v2/);break;
    case 'S055':await choose('건설사',/^가상건설$/);break;
    case 'S008':await choose('신청 선택',/경비 정정/);break;
    case 'S004':await choose('보고 설정',/다음 월요일/);break;
    case 'S040':await tick(/^A현장$/);await tick(/^B현장$/);break;
    case 'S065':await typeField('바꿀 수량','4');break;
    case 'S068':await choose('현장 지정',/B현장/);break;
    case 'S080':await choose('반영 요청 선택',/CR1/);break;
    case 'S078':await choose('실습 사진 3 공정',/정리/);break;
    case 'S079':await choose('발행 도면',/D1/);break;
    case 'S097':await choose('항목',/^일보$/);break;
  }
}

// Independent expectations for the narrowed scope. Matching the returned table
// catches a mismatched render, and these values catch an unchanged or wrong query.
function verifyScope(id:string,data:(number|string)[][]){
  const col=(i:number)=>data.map(r=>r[i]);
  const first=(...values:string[])=>expect(col(0)).toEqual(values);
  switch(id){
    case 'S025':first('s1');break;
    case 'S026':expect(data).toHaveLength(2);expect(data[0][4]).toBe('registration1');break;
    case 'S027':first('p2','p3');break;
    case 'S021':first('r1');break;
    case 'S022':expect(col(5)).toEqual(['이름과 예금주 불일치','판독 불확실']);break;
    case 'S023':first('can2');break;
    case 'S013':first('A현장');expect(col(3)).toEqual([3]);break;
    case 'S017':expect(data.map(r=>r.slice(1,5))).toEqual([['2027-01-13','안산','가상지원팀',3]]);break;
    case 'S014':expect(col(2)).toEqual([2,1]);break;
    case 'S019':expect(data).toHaveLength(2);expect(col(1).every(t=>String(t).includes('7명'))).toBe(true);break;
    case 'S018':expect(col(4)).toEqual([1]);break;
    case 'S016':expect(col(1)).toEqual(['2027-01-22']);break;
    case 'S028':expect(col(1)).toEqual(['청구']);break;
    case 'S029':expect(col(2)).toEqual([30000,15000]);break;
    case 'S032':expect(col(4).sort()).toEqual(['금액 차이','경비 누락','전표 누락'].sort());break;
    case 'S033':expect(col(3)).toEqual(['20~21일']);break;
    case 'S036':expect(data.map(r=>r.slice(1,4))).toEqual([[40000,12000,28000]]);break;
    case 'S035':expect(col(3)).toEqual([586344,586344,520100,520100]);break;
    case 'S052':expect(col(2)).toEqual([20000]);expect(data[0][3]).toContain('영수증B');break;
    case 'S094':expect(col(5)).toEqual(['h2']);break;
    case 'S046':expect(col(3)).toEqual([60000,0,'자료 부족']);break;
    case 'S048':first('checkB');break;
    case 'S047':expect(data).toEqual([['금액',450000,450000],['상태','확정','확정'],['메모',expect.any(String),'가상 검수']]);break;
    case 'S053':expect(col(3)).toEqual([1.5,-0.5]);break;
    case 'S054':first('w2','w3');break;
    case 'S049':expect(col(4)).toEqual(['누락']);break;
    case 'S055':expect(col(3).at(-1)).toBe(50000);break;
    case 'S044':first('w1','w2');break;
    case 'S057':expect(col(1).reduce<number>((n,v)=>n+Number(v),0)).toBe(2);break;
    case 'S058':first('w2');break;
    case 'S024':case 'S060':first('app2');break;
    case 'S091':first('login2');break;
    case 'S005':expect(col(5)).toEqual(['F1']);break;
    case 'S006':first('R0','R2');break;
    case 'S008':first('r1');break;
    case 'S007':expect(col(2)).toEqual(['기한 경과','오늘 마감','내일 이후']);break;
    case 'S073':expect(col(4)).toEqual(['M1','M2']);break;
    case 'S074':expect(col(1)).toEqual(['2027-01-13']);break;
    case 'S075':expect(col(2)).toEqual(['팀장님, 영수증을 첨부해 주세요.']);break;
    case 'S004':expect(current()).toContain('2027-01-18');expect(current()).toContain('중단하려면');break;
    case 'S069':expect(col(2)).toEqual(['일정 8']);break;
    case 'S070':case 'S071':first('doc2');break;
    case 'S072':expect(col(4)).toEqual([-2]);break;
    case 'S037':expect(data.map(r=>r.slice(0,5))).toEqual([['A현장','P1',16,4,4]]);break;
    case 'S040':expect(col(3)).toEqual(['O0, O1','O2']);break;
    case 'S065':expect(data.at(-1)?.slice(-2)).toEqual([38500,67100]);break;
    case 'S067':expect(data).toEqual([['E0','모의 공급사','가상 변경회사']]);break;
    case 'S068':expect(col(2)).toEqual(['E1','T2']);break;
    case 'S066':expect(col(5)).toEqual([30000]);break;
    case 'S062':expect(data.map(r=>r.slice(0,2))).toEqual([['N1','p1']]);break;
    case 'S063':
      expect(data).toEqual([['메모','기존','실습 메모'],['입금','K1 · 10000, K2 · 4000','K1 · 10000, K2 · 4000'],['잔액',16000,16000]]);
      break;
    case 'S077':expect(col(5)).toEqual(['A1, B1']);break;
    case 'S080':first('CR1');break;
    case 'S078':expect(data).toEqual([['P3','실습 사진 3','정리','수동 지정']]);break;
    case 'S079':expect(col(3)).toEqual(['RV1']);break;
    case 'S085':expect(col(6)).toEqual(['E2']);break;
    case 'S086':expect(col(2)).toEqual(['IMG2']);break;
    case 'S087':first('W1');break;
    case 'S088':expect(col(4)).toEqual(['검토 가능','승인·판본 확인']);break;
    case 'S090':first('팀장','DEV');expect(col(2)).toEqual(['제거','제거']);break;
    case 'S092':expect(col(4)).toEqual(['a2']);break;
    case 'S095':first('up1');expect(data[0][2]).toContain('sync1');break;
    case 'S096':first('재현');break;
    case 'S097':expect(col(4)).toEqual(['e1','e2']);break;
    case 'S099':expect(data).toEqual([['매니저','미결 보기','운영만','diff2']]);break;
    case 'S098':first('PC','모바일 384px');break;
    case 'S100':expect(data).toHaveLength(6);expect(data[5][0]).toBe('권한 회수');break;
    default:throw Error('Missing check '+id);
  }
}

const signed:Record<string,string[]>={
  S027:['new-p2','new-p3'],S023:['worker-can2'],S016:['leave-2027-01-22'],
  S035:['car1_2027-02','car1_2027-03'],S047:['s1'],S074:['todo-M1'],S004:['weekly'],
  S067:['E0'],S063:['X1'],S078:['record-P3']
};
const reviews:Record<string,string>={S008:'r1',S024:'app2',S091:'login2',S032:'v2',S080:'CR1'};
async function bench(id:string,next:string){
  expect(last().job).toBe(id);
  expect(exchanges).toHaveLength(1);
  await beforeFollow(id);
  const parent=last().id;
  expect(parent).toBeTruthy();
  await ask(next);
  expect(exchanges.at(-1)?.input).toMatchObject({action:'agentBench',previous:parent,refine:true});
  await afterFollow(id);
  const result=last();
  expect(result.job).toBe(id);
  for(let i=1;i<exchanges.length;i++){
    expect(exchanges[i].input.previous).toBe(exchanges[i-1].output.id);
    expect(exchanges[i].output.job).toBe(id);
  }
  expect(rows()).toEqual(result.plan.rows.map(row=>row.map(show)));
  verifyScope(id,result.plan.rows);
  if(reviews[id]){
    const dialog=screen.getByLabelText(result.plan.inspector!.title,{selector:'dialog'});
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveTextContent(reviews[id]);
    expect(result.plan.inspector?.id).toBe(reviews[id]);
    for(const [label,v] of result.plan.inspector!.facts){
      expect(dialog).toHaveTextContent(label);
      expect(dialog).toHaveTextContent(show(v));
    }
    await button(/검토 마치기/,dialog);
  }
  if(['S055','S068','S079'].includes(id)){
    await button(/원장 대조 후 .* 받기/);
    expect(last().verifiedId).toBe(result.id);
    expect(files).toHaveLength(1);
    if(id==='S055')expect((await getExcel()).at(-1)?.[3]).toBe(50000);
    else if(id==='S068'){
      expect(pdfText[0]).toHaveLength(2);
      expect(pdfText[0][0]).toContain('E1');
      expect(pdfText[0][1]).toContain('T2');
      for(const text of pdfText[0]){
        expect(text).toContain('B현장');
        expect(text).toContain('4,600');
        expect(text).not.toContain('A현장');
      }
    }else{
      expect(pdfText[0]).toHaveLength(3);
      expect(pdfText[0][0]).toContain('출입구남측');
      expect(pdfText[0][1]).toContain('P1-B');
      expect(pdfText[0][2]).toContain('RV1');
      expect(pdfText[0].join('')).not.toMatch(/RV[23]|비공개/);
    }
  }
  expect(exchanges.filter(e=>e.input.action==='agentBenchApprove')).toHaveLength(0);
  if(!signed[id]){
    expect(result.plan.approval).toBeFalsy();
    return;
  }
  expect(result.plan.approval).toBeTruthy();
  await button(/^확인 후 가상 원장에 반영$/);
  const receipt=last().receipt;
  expect(receipt).toBeTruthy();
  expect(last().verified).toBe(true);
  expect(last().evidence).toEqual(signed[id]);
  expect(current()).toContain('원장 재조회 일치');
  expect(current()).toContain(receipt);
  await button(/^접수 결과 다시 확인$/);
  expect(exchanges.slice(-3).map(e=>e.input.action)).toEqual(['agentBenchApprove','agentBenchRead','agentBenchRead']);
  expect(last()).toMatchObject({receipt,verified:true,evidence:signed[id]});
}

if(process.env.CY_AGENT_CONVERSATION==='1'&&process.env.GCLOUD_PROJECT==='demo-cy-agent-chat'){
  beforeAll(async()=>{
    expect(practiceExamples).toHaveLength(80);
    expect(new Set(practiceExamples.map(r=>r.id)).size).toBe(80);
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8380');
    worker=fork('scripts/test-agent-chat-work.cjs',['--inside','--conversation-worker'],{stdio:['ignore','inherit','inherit','ipc']});
    const ready=new Promise<Result>((resolve,reject)=>pending.set(0,{resolve,reject}));
    worker.on('message',({n,value,error,pages}:{n:number;value:Result;error?:string;pages?:string[]})=>{
      if(pages)pdfText.push(pages);
      const ticket=pending.get(n);
      pending.delete(n);
      if(error)ticket?.reject(Error(error));else ticket?.resolve(value);
    });
    worker.on('exit',code=>{
      for(const entry of pending.values())entry.reject(Error('Worker exited '+code));
      pending.clear();
    });
    await ready;
  },70000);
  beforeEach(()=>{
    jest.spyOn(Date,'now').mockReturnValue(Date.parse('2027-01-12T10:00:00+09:00'));
    (hubRequest as jest.Mock).mockImplementation((action:string,body:object)=>request({action,...body}));
    URL.createObjectURL=jest.fn((blob:Blob)=>{files.push(blob);return 'blob:practice';});
    URL.revokeObjectURL=jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
    const dialog=Object.getPrototypeOf(document.createElement('dialog'));
    dialog.showModal=function(){this.setAttribute('open','');};
    dialog.close=function(){this.removeAttribute('open');};
  });
  afterAll(()=>{
    if(worker?.connected)worker.disconnect();
    jest.restoreAllMocks();
  });
  const cases=practiceExamples;
  test.each(cases)('$id $ask → $next',async({ask:first,id,next})=>{
    exchanges.length=problems.length=files.length=pdfText.length=0;
    window.history.replaceState({},'','/reports/ai-workspace?agentDemo=dev&hub=agent&flow=2');
    render(<AiWorkspace pcDev features={['screenCheck','read','export','workHub','menuActions']} client={client}/>);
    await screen.findByLabelText('업무 요청');
    expect(pilot()).not.toBeNull();
    await ask(first);
    if(['S081','S082','S084','S011'].includes(id))await workbook(id,next);
    else if(['S010','S041','S043','S001','S003','S093','S089'].includes(id))await inquire(id,next);
    else await bench(id,next);
  },90000);
}else test.skip('Run the conversation suite on dedicated emulators with --conversation',()=>{});
