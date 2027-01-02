import {render,screen,act,fireEvent,cleanup,within} from '@testing-library/react';
import {Workspace,CheckPanel,Exports} from './Workspace.jsx';
import {examples,parseWork} from './work/engine.mjs';
import {work,ledgers,reportSpec} from './work/catalog.mjs';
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
  const expected=reportSpec(id,access).sources.filter(k=>!['attachment','history','local','events'].includes(ledgers[k].filter));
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

test('a named team miss can be replaced by an ordinal and cleared without a new read',()=>{
  const activeForm={current:null},job={...start(examples.get('S029')),team:'1팀'};
  watchWorkSource.mockImplementation((a,k,r,next)=>{
    next({rows:[{id:'e1',teamId:'x',teamName:'서부',amount:100},{id:'e2',teamId:'y',teamName:'동부',amount:200}]});
    return ()=>{};
  });
  const panel=task=><Workspace {...props} activeForm={activeForm} job={task}/>;
  const view=render(panel(job));
  expect(screen.getByText(/팀명을 확인하고/)).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
  act(()=>{activeForm.current('첫 번째 청구 팀 선택해줘');});
  const chosen=props.go.mock.calls[0][0];
  expect(chosen).toMatchObject({team:'',selectedTeamId:'x'});
  view.rerender(panel(chosen));
  expect(screen.getByRole('combobox',{name:/청구 팀/}).value).toBe('x');
  expect(screen.getByRole('table').textContent).toContain('서부');
  expect(screen.getByRole('table').textContent).not.toContain('동부');
  view.rerender(panel(parseWork('전체 팀으로 보여줘',chosen,range,day)));
  expect(screen.getByRole('combobox',{name:/청구 팀/}).value).toBe('');
  expect(screen.getByRole('table').textContent).toContain('동부');
  expect(watchWorkSource).toHaveBeenCalledTimes(1);
});
test('only missed classifications are retried, preserving the first result without further reads or exports',async()=>{
  const answer=body=>JSON.parse(body.contents[0].parts[0].text).conversations.map(([q])=>[...examples.values()].find(x=>x.ask===q).id);
  askGemini.mockImplementation(async(uid,body)=>{
    const ids=answer(body);
    return {first:ids.map(id=>id==='S041'?'S043':id),next:ids};
  });
  verifyFiles.mockResolvedValue(1);
  render(<CheckPanel access={access} base={range} choose={jest.fn()} templates={[]}/>);
  fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
  await act(async()=>fireEvent.click(screen.getByText('Gemini 포함 80개 점검')));
  expect(screen.getByText(/두 질문 일치 79개/)).toBeTruthy();
  const readCount=watchWorkSource.mock.calls.length,fileCount=verifyFiles.mock.calls.length;
  const retry=()=>screen.getByText(/Gemini 미확인 1개만 재검사/);
  expect(retry().textContent).toContain('최대 1회');
  let finish;
  askGemini.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  fireEvent.click(retry());
  fireEvent.click(screen.getByText('점검 중지'));
  await act(async()=>finish({first:['S041'],next:['S041']}));
  expect(screen.getByText(/이전 결과 유지/)).toBeTruthy();
  askGemini.mockImplementationOnce(async()=>({first:['S041'],next:['S041']}));
  await act(async()=>fireEvent.click(retry()));
  expect(askGemini).toHaveBeenCalledTimes(10);
  expect(answer(askGemini.mock.calls[9][1])).toEqual(['S041']);
  expect(screen.getByText(/두 질문 일치 80개/)).toBeTruthy();
  expect(screen.getByText('두 질문 일치 · 최초 첫 질문 불일치 (S043)')).toBeTruthy();
  expect(screen.queryByText(/Gemini 미확인/)).toBeNull();
  expect(watchWorkSource).toHaveBeenCalledTimes(readCount);
  expect(verifyFiles).toHaveBeenCalledTimes(fileCount);
});
test('a failure in request seven offers the twenty unverified tasks, not a full rerun',async()=>{
  let n=0;
  askGemini.mockImplementation(async(uid,body)=>{
    if(++n===7)throw Error('응답 중단');
    const first=JSON.parse(body.contents[0].parts[0].text).conversations.map(([q])=>[...examples.values()].find(x=>x.ask===q).id);
    return {first,next:first};
  });
  render(<CheckPanel access={access} base={range} choose={jest.fn()} templates={[]}/>);
  fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
  await act(async()=>fireEvent.click(screen.getByText('Gemini 포함 80개 점검')));
  expect(screen.getByText(/유효 응답 60개/)).toBeTruthy();
  expect(screen.getAllByText('미호출')).toHaveLength(10);
  expect(screen.getAllByText('호출 실패')).toHaveLength(10);
  await act(async()=>fireEvent.click(screen.getByText('Gemini 미확인 20개만 재검사 (최대 2회)')));
  expect(n).toBe(9);
  expect(screen.getByText(/두 질문 일치 80개/)).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('one report can check only the two public questions without resending its private context',async()=>{
  askGemini.mockResolvedValue({first:['S041'],next:['S041']});
  const job={...start(examples.get('S041')),selectedTeamId:'private-team',detail:true};
  const view=render(<Workspace {...props} job={job} assistant/>);
  const reads=watchWorkSource.mock.calls.length;
  fireEvent.click(screen.getByText('이 업무의 Gemini 분류 확인'));
  expect(askGemini).not.toHaveBeenCalled();
  await act(async()=>fireEvent.click(screen.getByText('이 업무만 Gemini로 확인 (1회)')));
  expect(screen.getByText('두 질문 일치')).toBeTruthy();
  expect(askGemini).toHaveBeenCalledTimes(1);
  const body=askGemini.mock.calls[0][1];
  expect(JSON.stringify(body)).not.toContain('private-team');
  const x=examples.get('S041');
  expect(JSON.parse(body.contents[0].parts[0].text).conversations).toEqual([[x.ask,x.next]]);
  expect(watchWorkSource).toHaveBeenCalledTimes(reads);
  view.rerender(<Workspace {...props} job={job} assistant={false}/>);
  expect(screen.queryByText('이 업무의 Gemini 분류 확인')).toBeNull();
});

test('the list validates a subset before invoking Gemini and before opening any ledger',async()=>{
  verifyFiles.mockResolvedValue(1);
  askGemini.mockResolvedValue({first:['S041'],next:['S041']});
  render(<CheckPanel access={access} base={range} choose={jest.fn()} templates={[]}/>);
  fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
  const select=screen.getByLabelText('점검할 업무 번호 또는 코드');
  fireEvent.change(select,{target:{value:'2, S999'}});
  expect(screen.getByText('대화·파일까지 점검').disabled).toBeTruthy();
  fireEvent.click(screen.getByText('Gemini 포함 0개 점검'));
  expect(askGemini).not.toHaveBeenCalled();
  expect(watchWorkSource).not.toHaveBeenCalled();
  fireEvent.change(select,{target:{value:'2, S041'}});
  await act(async()=>fireEvent.click(screen.getByText('Gemini 포함 1개 점검')));
  expect(askGemini).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/두 질문 일치 1개/)).toBeTruthy();
  expect(watchWorkSource.mock.calls.map(x=>x[1])).toEqual(work.S041.sources);
  fireEvent.change(select,{target:{value:'S099'}});
  expect(screen.queryByText(/두 질문 일치 1개/)).toBeNull();
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
});
test('missing inputs can lead to a separate evidence export and back within the same account and month',()=>{
  const first=start(examples.get('S016'));
  const view=render(<Workspace {...props} job={first}/>);
  expect(screen.queryByText('엑셀 다운로드')).toBeNull();
  fireEvent.click(screen.getByText('근거 분석표 엑셀·PDF'));
  const follow=props.run.mock.calls[0][0];
  const basis=parseWork(follow,first,range,day);
  expect(basis.format).toBe('both');
  view.rerender(<Workspace {...props} job={basis}/>);
  expect(screen.getByRole('heading').textContent).toContain('조회 근거 분석');
  expect(screen.getByText('본인 작업자 연결')).toBeTruthy();
  expect(screen.queryByText('결과 요약')).toBeNull();
  expect(screen.getByText('엑셀 다운로드')).toBeTruthy();
  expect(screen.getByText('PDF 다운로드')).toBeTruthy();
  fireEvent.click(screen.getByText('원래 결과 보여줘'));
  const restored=parseWork(props.run.mock.calls[1][0],basis,range,day);
  view.rerender(<Workspace {...props} job={restored}/>);
  expect(restored.from).toBe(first.from);
  expect(screen.queryByText('PDF 다운로드')).toBeNull();
  expect(watchWorkSource).toHaveBeenCalledTimes(2);
  expect(askGemini).not.toHaveBeenCalled();
});

test('the last answered group is resumed only on explicit action and all sources are reread',async()=>{
  const key='cy.check.v1.sample';
  const resume=await import('./work/resume.mjs');
  const spy=jest.spyOn(resume,'resumeKey').mockResolvedValue(key);
  try{
    resume.persistCheckpoint(key,{month:'2026-12',monthly:true,ids:['S041','S043'],matches:['S041'],done:1});
    askGemini.mockResolvedValue({first:['S043'],next:['S043']});
    verifyFiles.mockResolvedValue(1);
    await act(async()=>{render(<CheckPanel access={access} base={range} choose={jest.fn()} templates={[]}/>);});
    fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
    expect(askGemini).not.toHaveBeenCalled();
    await act(async()=>fireEvent.click(screen.getByText('이어서 점검 · Gemini 최대 1회')));
    expect(askGemini).toHaveBeenCalledTimes(1);
    expect(JSON.parse(askGemini.mock.calls[0][1].contents[0].parts[0].text).conversations).toEqual([[examples.get('S043').ask,examples.get('S043').next]]);
    expect(watchWorkSource.mock.calls.map(a=>a[1])).toEqual(expect.arrayContaining(['daily','settlement']));
    expect(screen.getByText(/이전 일치 1개/)).toBeTruthy();
    expect(resume.readCheckpoint(key)).toBeNull();
  }finally{spy.mockRestore();sessionStorage.removeItem(key);}
});

test('the comparison chart opens with the request and can be collapsed',async()=>{
  const {Overview}=await import('./Activity.jsx');
  const report={columns:['팀','수익률(%)'],rows:[['1팀',12],['2팀',8]]};
  const view=render(<Overview report={report}/>);
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false');
  view.rerender(<Overview report={report} requested/>);
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false');
});

import Briefing,{signalReport} from './Briefing.jsx';
import {examplesForFlow} from './work/dialogue.mjs';
import {MobileTabs} from './Activity.jsx';
test('briefing subscribes only to permitted signals and releases them without model calls',()=>{
  const release=jest.fn(),scope={...access,paths:['/tasks'],views:[]};
  watchWorkSource.mockImplementation((a,k,range,next)=>{next({rows:[]});return release;});
  const view=render(<Briefing access={scope} run={props.run}/>);
  expect(watchWorkSource.mock.calls.map(c=>c[1])).toEqual(['tasks','requested']);
  expect(screen.getByText('원장 0건')).toBeTruthy();
  view.unmount();expect(release).toHaveBeenCalledTimes(2);expect(askGemini).not.toHaveBeenCalled();
  expect(signalReport(scope,day,{})[0].state).toBe('조회 중');
  expect(signalReport(scope,day,{tasks:{error:true}})[0].state).toBe('연결 확인');
  expect(signalReport(scope,day,{tasks:{rows:[{id:'me',dueDate:day,assignee:scope.uid}]},requested:{rows:[]}})[0].count).toBe(1);
});
test('opening detail in the same flow keeps subscriptions and invalidates prepared documents on revocation',()=>{
  const observers={},job=parseWork(examplesForFlow.pay,null,range,day);
  watchWorkSource.mockImplementation((a,k,r,next)=>{observers[k]=next;next({rows:[]});return ()=>{};});
  const view=render(<Workspace {...props} job={job}/>);
  expect(screen.getByText('엑셀 다운로드')).toBeTruthy();
  fireEvent.click(within(screen.getByLabelText('검토 항목')).getByRole('button',{name:/급여와 가불 검토/}));
  view.rerender(<Workspace {...props} job={props.go.mock.calls[0][0]}/>);
  expect(watchWorkSource).toHaveBeenCalledTimes(3);
  act(()=>observers.payroll({error:'거절'}));
  expect(screen.getByRole('alert').textContent).toContain('거절');
  expect(screen.queryByRole('table')).toBeNull();expect(screen.queryByText('PDF 다운로드')).toBeNull();
});
test('briefing queries yesterday daily, tomorrow shifts, and current month spending even over a year boundary',()=>{
  const job=parseWork(examplesForFlow.brief,null,range,'2027-01-01');
  render(<Workspace {...props} job={job}/>);
  const dates=Object.fromEntries(watchWorkSource.mock.calls.map(([,k,r])=>[k,r]));
  expect(dates.daily).toEqual({from:'2026-12-31',to:'2026-12-31'});
  expect(dates.shifts).toEqual({from:'2027-01-02',to:'2027-01-02'});
  expect(dates.expenses).toEqual(monthRange('2027-01'));
});
test('preview does not offer exports, approve, send, request or save and resets on target change',()=>{
  const job=parseWork('정산 수정 승인 전 미리보기',null,range,day);
  watchWorkSource.mockImplementation((a,k,r,next)=>{next({rows:['a','b'].map(id=>({id,teamName:id,summary:{net:300}}))});return ()=>{};});
  const activeForm={};
  render(<Workspace {...props} activeForm={activeForm} job={job} format="both"/>);
  act(()=>{activeForm.current('첫 번째 정산 대상 선택해줘');});
  act(()=>{activeForm.current('금액 400원으로 계산해줘');});
  expect(screen.getByRole('table').textContent).toContain('100');
  expect(screen.queryByRole('button',{name:/다운로드|승인|전송|저장|보관/})).toBeNull();
  act(()=>{activeForm.current('두 번째 정산 대상 선택해줘');});
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getByRole('spinbutton').value).toBe('');
  expect(saveBytes).not.toHaveBeenCalled();expect(excelBytes).not.toHaveBeenCalled();expect(askGemini).not.toHaveBeenCalled();
});
test('the phone document tab can open a file, but stays disabled for previews',()=>{
  const select=jest.fn();
  const view=render(<MobileTabs select={select} page="result" docs={false}/>);
  expect(screen.getByRole('button',{name:'문서'}).disabled).toBe(true);
  view.rerender(<MobileTabs select={select} page="result" docs={true}/>);
  fireEvent.click(screen.getByRole('button',{name:'문서'}));expect(select).toHaveBeenCalledWith('docs');
});

test('both files can be verified and downloaded together without requesting either first',async()=>{
  const xlsx=new Uint8Array([1]),pdf=new Uint8Array([2]),zip=new Uint8Array([3]);
  excelBytes.mockResolvedValue(xlsx);pdfBytes.mockResolvedValue(pdf);
  bundleFiles.mockResolvedValue(zip);verifyFiles.mockResolvedValue(1);
  const report={title:'현장별 분석',rows:[[5]],missing:[]};
  const view=render(<Exports report={report}/>);
  const button=screen.getByRole('button',{name:/둘 다 받기/});
  await act(async()=>fireEvent.click(button));
  expect(verifyFiles).toHaveBeenCalledWith(report,expect.any(Function),undefined,{xlsx,pdf});
  expect(bundleFiles).toHaveBeenCalledWith(report,{xlsx,pdf});
  expect(saveBytes).toHaveBeenCalledWith(zip,report,'zip');
  expect(screen.getByText(/엑셀·PDF 재열기 확인/)).toBeTruthy();
  await act(async()=>fireEvent.click(button));
  expect(excelBytes).toHaveBeenCalledTimes(1);expect(pdfBytes).toHaveBeenCalledTimes(1);
  view.rerender(<Exports report={{...report,previewOnly:true}} format="both"/>);
  expect(screen.queryByRole('button')).toBeNull();
});
test('an unverifiable pair or a superseded query never triggers a ZIP download',async()=>{
  excelBytes.mockResolvedValue(new Uint8Array([1]));pdfBytes.mockResolvedValue(new Uint8Array([2]));
  verifyFiles.mockRejectedValueOnce(Error('document'));
  const report={title:'테스트',rows:[[2]],missing:[]};
  const view=render(<Exports report={report}/>);
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:/둘 다 받기/})));
  expect(screen.getByRole('alert')).toBeTruthy();
  let finish;
  excelBytes.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  fireEvent.click(screen.getByRole('button',{name:/둘 다 받기/}));
  view.rerender(<Exports report={{...report,rows:[[3]]}}/>);
  await act(async()=>finish(new Uint8Array([1])));
  expect(bundleFiles).not.toHaveBeenCalled();expect(saveBytes).not.toHaveBeenCalled();
});
test('the batch panel retains a completed check across a regular assistant turn',async()=>{
  const p={access,base:range,choose:jest.fn(),templates:[]};
  const view=render(<CheckPanel {...p}/>);
  fireEvent.click(screen.getByText('내 계정으로 80개 업무 점검'));
  fireEvent.change(screen.getByLabelText('점검할 업무 번호 또는 코드'),{target:{value:'1 3'}});
  await act(async()=>fireEvent.click(screen.getByText('권한과 조회 점검 시작')));
  expect(await screen.findByText(/2 \/ 2 확인 완료/)).toBeTruthy();
  view.rerender(<CheckPanel {...p} paused/>);
  expect(view.container.querySelector('details').hidden).toBe(true);
  view.rerender(<CheckPanel {...p}/>);
  expect(screen.getByText(/2 \/ 2 확인 완료/)).toBeTruthy();
  expect(screen.getByLabelText('점검할 업무 번호 또는 코드').value).toBe('1 3');
  expect(askGemini).not.toHaveBeenCalled();
});
test('shortcuts use the chosen month and hide unauthorized queries',()=>{
  const {QuickStarts}=require('./Desk.jsx');
  const run=jest.fn();
  const view=render(<QuickStarts access={access} month="2026-11" run={run}/>);
  for(const [label,flow] of [['팀별 수익률','margin'],['급여 마감','pay'],['자재 입출고','stock'],['오늘 브리핑','brief']]){
    fireEvent.click(screen.getByRole('button',{name:label}));
    const job=parseWork(run.mock.calls.at(-1)[0],null,range,day);
    expect(job?.portfolio?'margin':job?.flow).toBe(flow);
    expect(job?.from).toBe(flow==='brief'?range.from:'2026-11-01');
  }
  view.rerender(<QuickStarts access={{...access,views:[],paths:[]}} month="2026-11" run={run}/>);
  expect(screen.queryByText('팀별 수익률')).toBeNull();expect(screen.queryByText('급여 마감')).toBeNull();
});

test('no income ranking offers a single deliberate move to the prior month with the same file choice',()=>{
  const job={...parseWork('12월 전체 팀 수익률 하위 3팀 전월과 비교해줘',null,range,day),localPlan:true};
  const doc={yearMonth:'2026-12',teamId:'t',teamName:'1팀',sales:[],purchases:[],deductions:[],additions:[]};
  watchWorkSource.mockImplementation((a,k,r,cb)=>{cb({rows:k==='settlement'?[doc]:[]});return ()=>{};});
  render(<Workspace {...props} job={job} format="pdf"/>);
  expect(screen.getByText(/기본 순서로 분석/)).toBeTruthy();
  expect(screen.getByText(/수익률 순위를 계산하지/)).toBeTruthy();
  expect(props.go).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'2026-11 같은 조건으로 보기'}));
  expect(props.go).toHaveBeenCalledWith(expect.objectContaining({from:'2026-11-01',to:'2026-11-30',format:'pdf',rank:job.rank,compare:true,localPlan:false}));
  expect(askGemini).not.toHaveBeenCalled();
});
