import * as x from 'xlsx';
import {integratedSheet,parseDaily,workbookCommand,required,fieldsFor,unsupportedBook,makeDailyBook,issueRows,checkDaily} from './dailyWorkbook';
test('통합DB 가상 출역표는 27열에서 미결 금액만 지정한 뒤 담당팀과 소속팀을 따로 유지한다',async()=>{
  const [sheet]=await parseDaily(await makeDailyBook('통합예시'),true);
  expect(sheet.keys).toHaveLength(27);
  expect(sheet.keys.filter(key=>!key)).toHaveLength(1);
  expect(checkDaily([sheet])).toBeUndefined();
  sheet.keys[21]='amount';
  const ok=checkDaily([integratedSheet({...sheet,manual:[21]})]);
  expect(ok?.valid.map(r=>[r.row,r.teamName,r.fields.workerTeamName,r.fields.amount])).toEqual([[2,'1팀','2팀','50000'],[3,'1팀','1팀','25000']]);
  const [plain]=await parseDaily(await makeDailyBook('가상예시'));
  const next=integratedSheet({...plain,manual:[2,6]});
  expect(next.keys[2]).toBe('');
  expect(next.keys[6]).toBe('unitPrice');
  expect(integratedSheet(next)).toBe(next);
});
const file=(sheets:(number|string)[][][])=>{
  const wb=x.utils.book_new();
  sheets.forEach((sheet,i)=>x.utils.book_append_sheet(wb,x.utils.aoa_to_sheet(sheet),'원장'+i));
  return x.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer;
};
const title=['일자','현장','팀','이름','공수'];
const first=['2027-01-02','A현장','1팀','가상하나',1];
test('대량등록 필드로 연습용 양식을 만들고 다시 열며 필수 열만 확인한다',async()=>{
  expect(workbookCommand('사용 가능한 일보 엑셀 양식과 작성법을 찾아줘')).toEqual({stage:'template'});
  expect(workbookCommand('그 양식에서 꼭 채울 열을 알려줘',true)?.only).toBe('required');
  expect(required.map(f=>f.label)).toEqual(['날짜','현장명','팀명','작업자명','공수']);
  const sample=await parseDaily(await makeDailyBook('양식'));
  expect(sample[0].keys).toHaveLength(11);
  expect(checkDaily(sample)?.valid[0].units).toBe(1);
});
test('이름이 겹치거나 형식이 맞지 않는 열은 직접 선택할 때까지 중단한다',async()=>{
  expect(workbookCommand('첨부한 엑셀 열과 통합DB 필드를 연결해줘')?.stage).toBe('mapping');
  const [s]=await parseDaily(file([[title.concat('성명','열X'),first.concat('테스트','A')]]));
  expect(s.keys.slice(3)).toEqual(['','manDay','','']);
  expect(checkDaily([s])).toBeUndefined();
  s.keys.splice(3,4,'workerName','manDay','-','-');
  expect(checkDaily([s])!.valid[0].workerName).toBe('가상하나');
  const [bad]=await parseDaily(file([[title,[...first.slice(0,4),'수량미상']]]));
  expect(bad.keys[4]).toBe('');
});
test('서로 다른 시트 중복 양쪽과 누락 원본 행 번호를 그대로 보존하고 xlsx에서 검증한다',async()=>{
  const sheets=await parseDaily(file([[title,first],[title,[],first,['2027-01-03','B현장','3팀','',1]]]));
  const issues=issueRows(sheets,false);
  expect(issues.map(row=>row.slice(0,2))).toEqual([['원장0',2],['원장1',3],['원장1',4]]);
  const missing=issueRows(sheets,true);
  expect(missing).toEqual([['원장1',4,'작업자명 누락']]);
  const reopened=x.read(await makeDailyBook('오류',missing),{type:'array'});
  expect(x.utils.sheet_to_json(reopened.Sheets['확인 필요'],{header:1}).slice(1)).toEqual(missing);
});
test('출역표 초안을 일자·현장·팀으로 나누고 오류와 정상 합계가 원본과 같다',async()=>{
  const state=checkDaily(await parseDaily(await makeDailyBook('가상예시')))!;
  expect(state.groups.map(lines=>lines.map(r=>[r.day,r.workerName,r.units]))).toEqual([[['2026-12-03','가상두리',1.5]]]);
  expect(state.valid.length+state.errors.length).toBe(4);
  expect(workbookCommand('오류 없는 행으로만 초안을 만들어줘',true)).toEqual({stage:'draft',only:'valid'});
  expect(workbookCommand('일보 엑셀 양식으로 바로 등록해줘')).toBeUndefined();
});
test.each([[false,46358],[true,44896]])('날짜 체계 %s와 표시 형식을 따르고 소수 표시 금액은 숫자로 유지한다',async(date1904,date)=>{
  const book=x.utils.book_new();
  book.Workbook={WBProps:{date1904}};
  const ws=x.utils.aoa_to_sheet([title.concat('단가'),[date,'A현장','1팀','가상일',1,50000]]);
  ws.A2.z='yyyy"년" m"월" d"일"';ws.F2.z='#,##0.00';
  x.utils.book_append_sheet(book,ws,'날짜');
  const state=checkDaily(await parseDaily(x.write(book,{bookType:'xlsx',type:'array'})))!;
  expect(state.valid[0].fields.unitPrice).toBe('50000');
  expect(state.valid[0].day).toBe('2026-12-02');
});
test.each(['현장담당팀','담당팀'])('%s과 작업자 소속팀을 구별한다',async(label)=>{
  const rows=file([[['날짜','현장명',label,'이름','공수','소속팀'],first.concat('2팀')]]);
  for(const forced of [true,false]){
    const data=await parseDaily(rows,forced);
    const worker=checkDaily(data)!.groups[0][0];
    expect(worker.teamName).toBe('1팀');
    expect(worker.fields.workerTeamName).toBe('2팀');
  }
});

test.each(['이 출역표에서 A현장만 일보 초안과 오류 행을 나눠줘','1팀만 오류 없는 행으로만 초안을 만들어 주세요','B현장 누락된 행만 보여 주세요'])('해석 못한 조건으로 전체 파일을 만들지 않는다 %s',q=>{
  expect(workbookCommand(q,true)).toBeUndefined();
  expect(unsupportedBook(q)).toBe(true);
});
test('통합DB 27열 전 행 검사와 원본행·ID 보존, 충돌 묶음 보류',async()=>{
  const labels=fieldsFor(true).map(f=>f.label);
  expect(labels).toHaveLength(27);
  const rows=Array.from({length:12},(_,i)=>labels.map(key=>
    ({'일보ID':'doc1','날짜':'2026-12-03','현장ID':'S1','현장명':'A현장','현장담당팀ID':'t1','현장담당팀':'1팀','이름':'가상','작업자ID':i===0?'w_a':i===1?'wa':'w'+i,
      '공수':i===2?0:1,'금액':i===2?0:50000,'단가':50000,'상태':i===2?'결근':'출근','현장구분':'도급','결제구분':'계산서'} as Record<string,string|number>)[key]??''));
  const edit=(row:number,key:string,v:string)=>{rows[row-2][labels.indexOf(key)]=v;};
  edit(3,'상태','미정');edit(3,'현장구분','엉뚱');edit(3,'결제구분','미정');edit(12,'금액','확인중');
  const load=()=>parseDaily(file([[labels,...rows]]),true);
  const sheets=await load();
  expect(sheets[0].keys).toEqual(fieldsFor(true).map(f=>f.key));
  const state=checkDaily(sheets)!;
  expect(state.valid.some(r=>r.row===4&&r.units===0)).toBe(true);
  expect(state.errors.map(r=>[r.row,r.errors])).toEqual([[3,['상태 오류','현장구분 오류','결제구분 오류']],[12,['금액 오류']]]);
  const issues=issueRows(sheets,false);
  const reopened=x.read(await makeDailyBook('오류',issues),{type:'array'});
  expect(x.utils.sheet_to_json(reopened.Sheets['확인 필요'],{header:1}).slice(1)).toEqual(issues);
  edit(5,'현장명','B현장');edit(6,'현장담당팀','2팀');
  const conflict=checkDaily(await load())!;
  expect(conflict.groups).toHaveLength(0);
  expect(conflict.errors.every(r=>r.errors.includes('현장 ID 연결 충돌')&&r.errors.includes('팀 ID 연결 충돌'))).toBe(true);
});
test('일반 일보의 0공수 제한은 유지된다',async()=>{
  const [sheet]=await parseDaily(file([[title,[...first.slice(0,4),0]]]));
  sheet.keys[4]='manDay';
  expect(checkDaily([sheet])!.errors[0].errors).toContain('공수 오류');
});
