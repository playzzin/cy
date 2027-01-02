import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {Reports} from './main.jsx';
import {ledgers} from './work/catalog.mjs';
import {askGemini,watchReports,watchWorkSource} from './live.mjs';
import {excelBytes,pdfBytes,verifyFiles} from './work/files.mjs';
import {Voice} from './Voice.jsx';

jest.mock('./live.mjs',()=>({watchWorkSource:jest.fn(),watchReports:jest.fn(),askGemini:jest.fn()}));
jest.mock('./work/files.mjs',()=>({
  excelBytes:jest.fn(),pdfBytes:jest.fn(),verifyFiles:jest.fn()
}));
const access={uid:'test',title:'경리',views:['daily'],paths:Object.values(ledgers).flatMap(x=>x.paths),bills:['room','vehicle']};
const ask=text=>{
  fireEvent.change(screen.getByLabelText('조회할 내용'),{target:{value:text}});
  fireEvent.click(screen.getByLabelText('조회'));
};
beforeEach(()=>{
  excelBytes.mockResolvedValue([1]);pdfBytes.mockResolvedValue([2]);verifyFiles.mockResolvedValue(true);
  askGemini.mockImplementation(async(uid,body)=>({steps:JSON.parse(body.contents[0].parts[0].text).required.map(i=>i.code)}));
  watchWorkSource.mockImplementation((a,k,range,cb)=>{
    const rows=[1,2].map(i=>{
      const item={id:'x'+i,teamId:'t'+i,teamName:i+'팀',date:range.from,siteId:'s'+i,siteName:i===1?'안산':'서울'};
      const person={workerId:'w'+i,name:'테스트이름',manDay:1.5,unitPrice:110000};
      return {daily:{...item,workers:[person]},payroll:{...item,rows:[{...person,workerName:person.name,totalManDay:1,grossAmount:110000,totalDeduction:10000,netAmount:100000}]},
        advances:{...item,...person,totalDeduction:10000}}[k];
    });
    cb({rows:rows.filter(Boolean)});return ()=>{};
  });
});
afterEach(()=>{jest.clearAllMocks();delete window.SpeechRecognition;});
test('one conversation keeps scope through comparison, documents, approval preview and discard',async()=>{
  render(<Reports access={access} saved={{current:null}}/>);
  expect(screen.queryByText('관리자 점검')).toBeNull();
  expect(watchReports).not.toHaveBeenCalled();
  expect(watchWorkSource.mock.calls.map(call=>call[1])).not.toContain('payroll');
  expect(askGemini).not.toHaveBeenCalled();
  ask('2026년 11월 급여 마감 전에 확인할 것만 알려줘');
  await screen.findByRole('heading',{name:'급여 마감'});
  ask('그중에 안산만');ask('1팀만');ask('10월과 비교');
  ask('대표님 보고용 엑셀하고 PDF 둘 다 줘');
  await waitFor(()=>expect(verifyFiles).toHaveBeenCalled());
  expect(askGemini).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(askGemini.mock.calls)).not.toMatch(/안산|테스트이름|110000|2026/);
  expect(verifyFiles.mock.calls[0][0].note).toMatch(/안산.*1팀/);
  ask('급여명세서 미리보기');
  const target=screen.getByRole('combobox',{name:/급여 대상/});
  expect(target.options).toHaveLength(2);
  expect(target.textContent).not.toContain('2팀');
  fireEvent.change(target,{target:{value:target.options[1].value}});
  expect(screen.getByText('승인 전 · 미반영')).toBeTruthy();
  ask('그대로 승인해줘');
  expect(screen.getByRole('alert').textContent).toContain('승인 전');
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
  fireEvent.click(screen.getByText('제안 버리고 분석으로'));
  expect(screen.getByRole('heading',{name:/급여 마감.*전월 비교/})).toBeTruthy();
  expect(screen.queryByText('승인 전 · 미반영')).toBeNull();
});
test('an unsupported filter cannot be followed by exporting an older result',()=>{
  render(<Reports access={access} saved={{current:null}}/>);
  ask('2026년 11월 급여 공수 차이 보여줘');
  expect(screen.getByText('엑셀 다운로드')).toBeTruthy();
  ask('외부지원 10만원 이상만');ask('엑셀과 PDF 둘 다 줘');
  expect(screen.getByRole('alert').textContent).toMatch(/직전 요청/);
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
  fireEvent.click(screen.getByText('이전 결과로 돌아가기'));
  expect(screen.getByText('엑셀 다운로드')).toBeTruthy();
});
test('voice requires local availability and never submits a request or installs a language pack',async()=>{
  const input={current:document.createElement('input')},write=jest.fn();
  let instance;
  class API{
    constructor(){instance=this;}
    start=jest.fn();
    abort=jest.fn();
  }
  API.prototype.processLocally=false;
  API.available=jest.fn().mockResolvedValueOnce('downloadable').mockResolvedValue('available');
  API.install=jest.fn();
  window.SpeechRecognition=API;
  const view=render(<Voice input={input} write={write}/>);
  const click=()=>act(async()=>{fireEvent.click(screen.getByLabelText('음성으로 입력'));});
  await click();expect(instance).toBeUndefined();expect(API.install).not.toHaveBeenCalled();
  await click();expect(instance.processLocally).toBe(true);expect(instance.lang).toBe('ko-KR');
  const event={results:[[{transcript:'지난달 급여 마감'}]]};
  act(()=>instance.onresult(event));
  expect(write).toHaveBeenCalledWith('지난달 급여 마감');
  view.rerender(<Voice input={input} write={write} disabled/>);
  act(()=>instance.onresult(event));expect(write).toHaveBeenCalledTimes(1);
  expect(instance.abort).toHaveBeenCalled();
});
