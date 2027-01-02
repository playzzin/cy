import {render,screen,act,fireEvent,cleanup,within} from '@testing-library/react';
import {Workspace,CheckPanel,Exports} from './Workspace.jsx';
import {examples,parseWork} from './work/engine.mjs';
import {work,ledgers} from './work/catalog.mjs';
import {monthRange} from './reports.mjs';
import {askGemini,watchWorkSource} from './live.mjs';
import {excelBytes,pdfBytes,saveBytes,bundleFiles,verifyFiles} from './work/files.mjs';
jest.mock('./live.mjs',()=>({watchWorkSource:jest.fn(),askGemini:jest.fn()}));
jest.mock('./work/files.mjs',()=>({excelBytes:jest.fn(),saveBytes:jest.fn(),pdfBytes:jest.fn(),bundleFiles:jest.fn(),verifyFiles:jest.fn()}));
const day='2026-12-22',range=monthRange('2026-12');
const access={uid:'fixture',paths:Object.values(ledgers).flatMap(x=>x.paths),views:['daily'],bills:['room','vehicle']};
const start=x=>parseWork(x.ask,null,range,day);
const props={access,go:jest.fn(),back:jest.fn(),templates:[],save:jest.fn(),run:jest.fn()};
afterEach(()=>{cleanup();jest.clearAllMocks();});
beforeEach(()=>watchWorkSource.mockImplementation((a,k,range,next)=>{next({rows:[],at:Date.now()});return ()=>{};}));
test.each([...examples.keys()])('%s mounts the actual analysis panel and continues within the same scope',id=>{
  const example=examples.get(id),job=start(example);
  const view=render(<Workspace {...props} job={job}/>);
  expect(screen.getByRole('heading').textContent).toBe(work[id].label);
  expect(screen.queryByRole('alert')).toBeNull();
  const panel=screen.getByRole('region',{name:'업무 분석 결과'});
  fireEvent.click(within(panel).getByRole('button',{name:example.next}));
  expect(props.run).toHaveBeenCalledWith(example.next);
  const next=parseWork(example.next,job,range,day);
  view.rerender(<Workspace {...props} job={next}/>);
  expect(screen.queryByRole('alert')).toBeNull();
  const expected=work[id].sources.filter(k=>!['attachment','history','local','events'].includes(ledgers[k].filter));
  expect(watchWorkSource.mock.calls.map(x=>x[1])).toEqual(expected);
});
test('any missing permission prevents all reads for the task',()=>{
  render(<Workspace {...props} access={{...access,paths:[]}} job={start(examples.get('S053'))}/>);
  expect(screen.getByRole('alert').textContent).toContain('월별 급여');
  expect(watchWorkSource).not.toHaveBeenCalled();
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
});
test('joined result disappears when one source fails, including a pending file',async()=>{
  const subscribers={};
  watchWorkSource.mockImplementation((a,k,r,cb)=>{subscribers[k]=cb;return ()=>{};});
  render(<Workspace {...props} job={start(examples.get('S053'))}/>);
  act(()=>subscribers.daily({rows:[{id:'a',teamId:'t',workers:[{workerId:'w',manDay:3}]}]}));
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
  act(()=>subscribers.payroll({rows:[{teamId:'t',rows:[{workerId:'w',totalManDay:2}]}]}));
  expect(screen.getByText('-1')).toBeTruthy();
  let complete;
  excelBytes.mockImplementation(()=>new Promise(r=>{complete=r;}));
  fireEvent.click(screen.getByRole('button',{name:'엑셀 다운로드'}));
  act(()=>subscribers.daily({error:'접근 거절'}));
  await act(async()=>complete(new Uint8Array([1])));
  expect(saveBytes).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('접근 거절');
  expect(screen.queryByText('-1')).toBeNull();
  expect(screen.queryByText('PDF 다운로드')).toBeNull();
});
test('a calendar change clears the old results immediately, and cached data cannot be downloaded',()=>{
  const callbacks=[];
  watchWorkSource.mockImplementation((a,k,r,cb)=>{callbacks.push(cb);return ()=>{};});
  const job=start(examples.get('S029'));
  const view=render(<Workspace {...props} job={job}/>);
  const row={status:'pending',amount:12345,chargeToTeamId:'t',chargeToTeamName:'1팀'};
  act(()=>callbacks[0]({rows:[row]}));
  expect(screen.getByText('12,345')).toBeTruthy();
  view.rerender(<Workspace {...props} job={{...job,...monthRange('2026-11')}}/>);
  act(()=>callbacks[0]({rows:[row]}));
  expect(screen.queryByText('12,345')).toBeNull();
  act(()=>callbacks[1]({rows:[row]}));
  act(()=>callbacks[1](null));
  expect(screen.queryByRole('table')).toBeNull();
});

test('a request for both files prepares them once and hides the stale pair on a result change',async()=>{
  const report={title:'표',rows:[[2]],missing:[]};
  excelBytes.mockResolvedValue(new Uint8Array([1]));pdfBytes.mockResolvedValue(new Uint8Array([2]));
  bundleFiles.mockResolvedValue(new Uint8Array([3]));
  const view=render(<Exports report={report} format="both"/>);
  const both=await screen.findByRole('button',{name:/둘 다 받기/});
  expect(saveBytes).not.toHaveBeenCalled();
  await act(async()=>fireEvent.click(both));
  expect(saveBytes).toHaveBeenCalledWith(new Uint8Array([3]),report,'zip');
  expect(excelBytes).toHaveBeenCalledTimes(1);
  expect(pdfBytes).toHaveBeenCalledTimes(1);
  view.rerender(<Exports report={{...report,rows:[[3]]}} format="both"/>);
  expect(screen.queryByRole('button',{name:/둘 다 받기/})).toBeNull();
});
test('batch checks all rows and opens an entry with the month of the check',async()=>{
  const choose=jest.fn();
  verifyFiles.mockResolvedValue(1);
  const {container}=render(<CheckPanel access={access} base={range} choose={choose} templates={[]}/>);
  fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
  await act(async()=>fireEvent.click(screen.getByText('대화·파일까지 점검')));
  expect(await screen.findByText(/80 \/ 80 확인 완료/)).toBeTruthy();
  expect(container.querySelectorAll('tbody tr').length).toBe(80);
  expect(verifyFiles).toHaveBeenCalled();
  expect(saveBytes).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(work.S053.label));
  expect(choose).toHaveBeenCalledWith(expect.objectContaining({id:'S053',...range}));
});

test('same form takes conversational option and proposed amount without querying again',async()=>{
  watchWorkSource.mockImplementation((a,key,r,cb)=>{
    cb({rows:key==='vehicles'?[{id:'car',type:'LEASE',name:'가상 차량',contract:{monthlyFee:250000}}]:[]});
    return ()=>{};
  });
  const activeForm={current:null};
  const view=render(<Workspace {...props} activeForm={activeForm} job={start(examples.get('S035'))}/>);
  act(()=>{activeForm.current('첫 번째 대상 차량 선택해줘');});
  act(()=>{activeForm.current('리스비 28만원으로 계산해줘');});
  expect(screen.getByText('30,000')).toBeTruthy();
  expect(screen.getByLabelText('대상 차량').value).toBe('car');
  expect(activeForm.current('세 번째 차량').error).toBeTruthy();
  expect(watchWorkSource).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(activeForm.current).toBeNull();
});
test('do not keep the previous item selection when a user changes the parent estimate',()=>{
  watchWorkSource.mockImplementation((a,k,r,cb)=>{
    cb({rows:['a','b'].map(id=>({id,estimateNo:id,items:[{label:id,unitPrice:100,quantity:1,amount:100}]}))});
    return ()=>{};
  });
  render(<Workspace {...props} job={start(examples.get('S065'))}/>);
  fireEvent.change(screen.getByLabelText('기준 견적'),{target:{value:'a'}});
  fireEvent.change(screen.getByLabelText('수량을 바꿀 품목'),{target:{value:'1'}});
  fireEvent.change(screen.getByLabelText('새 수량'),{target:{value:'4'}});
  expect(screen.getByText('400')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('기준 견적'),{target:{value:'b'}});
  expect(screen.getByLabelText('수량을 바꿀 품목').value).toBe('');
  expect(screen.queryByText('400')).toBeNull();
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
});

test('stored report export opens its underlying selection for the new period, never the template metadata',async()=>{
  const job=start(examples.get('S003'));
  const templates=[{id:'1',label:'외부지원 노무내역',from:'2026-07-01',fields:{team:'a'},job:{...start(examples.get('S041')),detail:true}}];
  render(<Workspace {...props} job={job} templates={templates} format="both"/>);
  expect(props.go).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('다시 조회할 양식'),{target:{value:'1'}});
  expect(props.go).toHaveBeenCalledTimes(1);
  expect(props.go).toHaveBeenCalledWith(expect.objectContaining({id:'S041',detail:true,from:job.from,format:'both',restore:{team:'a'}}));
  expect(excelBytes).not.toHaveBeenCalled();
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
});
test('only explicit batch opt-in calls Gemini, with no review values or ledger results in its requests',async()=>{
  askGemini.mockImplementation(async(uid,body)=>{
    expect(uid).toBe('fixture');
    const qs=JSON.parse(body.contents[0].parts[0].text).conversations;
    const first=qs.map(([q])=>[...examples.values()].find(x=>x.ask===q).id);
    return {first,next:[...first]};
  });
  verifyFiles.mockResolvedValue(1);
  const view=render(<CheckPanel access={access} base={range} choose={jest.fn()} templates={[]}/>);
  fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
  fireEvent.click(screen.getByLabelText(/추가 검토값/));
  fireEvent.change(screen.getByLabelText('현장 검색어'),{target:{value:'PrivateSearch'}});
  expect(askGemini).not.toHaveBeenCalled();
  await act(async()=>fireEvent.click(screen.getByText('Gemini 포함 80개 점검')));
  expect(askGemini).toHaveBeenCalledTimes(8);
  expect(JSON.stringify(askGemini.mock.calls)).not.toContain('PrivateSearch');
  expect(screen.getByText(/두 질문 일치 80개/)).toBeTruthy();
  expect(screen.getAllByText('두 질문 일치').length).toBe(80);
  expect(saveBytes).not.toHaveBeenCalled();
  view.rerender(<CheckPanel access={access} base={range} choose={jest.fn()} templates={[]} assistant={false}/>);
  expect(screen.queryByText('Gemini 포함 80개 점검')).toBeNull();
  expect(view.container.querySelectorAll('tbody tr').length).toBe(0);
});
test('stop cancels later model batches, pending responses and every related read',async()=>{
  let finish;
  askGemini.mockImplementation(()=>new Promise(r=>{finish=r;}));
  render(<CheckPanel access={access} base={range} choose={jest.fn()} templates={[]}/>);
  fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
  fireEvent.click(screen.getByText('Gemini 포함 80개 점검'));
  fireEvent.click(screen.getByText('점검 중지'));
  await act(async()=>finish({}));
  expect(watchWorkSource).not.toHaveBeenCalled();
  expect(askGemini).toHaveBeenCalledTimes(1);
  expect(askGemini.mock.calls[0][2].aborted).toBe(true);
});
