import React from 'react';
import '@testing-library/jest-dom';
import {render,screen,fireEvent,waitFor,within} from '@testing-library/react';
import type {Feature} from './AgentAccess';
import {MenuActionReview,MenuAbility} from './MenuAbility';
import {availableModes,canInvoke,controlsFor,hasLookup,hasSheet,matchCommand,MenuPick,modeName,
  sameControl,sourceURL,verifyMenu} from './menuCommands';
import {MenuSheet,matchSheet,readSheet,sheetTable,menuWorkbook} from './menuSheet';
import {sourceMap,modes} from './menuSourceMap';
import {findCurrent,MenuLink} from './menuWork';
import {hubRequest} from './workHubModel';
import {SourceActions} from './SourceActions';
import {landmarks} from './menuLandmarks';

jest.mock('./workHubModel',()=>({hubRequest:jest.fn(),describeError:(e:Error)=>e.message}));
jest.mock('file-saver',()=>({saveAs:jest.fn()}));
const api=hubRequest as jest.Mock;
const perms:Feature[]=['read','workHub','save','export','myChecklist','myRequests','menuActions','screenCheck'];
const memo={path:'/memos',text:'스마트 메모'};
const company={path:'/database/company-db',text:'회사 등록'};
const job:MenuPick={path:company.path,mode:'add'};
const result={id:'local-item',title:'가상 준비',priority:'medium',detail:'개인 메모',editable:true,status:'비공개',version:'v1'};
const sheet:MenuSheet={path:memo.path,mode:'output',proof:'p1',rows:[result]};
let links:MenuLink[];
const list=(e:Event)=>(e as CustomEvent).detail.push(...links);
beforeEach(()=>{
  api.mockReset();
  links=[memo,company,{path:'/hr/certificate',text:'재직증명서'}];
  window.addEventListener('cy-agent-visible-menu',list);
  window.history.replaceState(null,'',company.path);
});
afterEach(()=>{
  window.removeEventListener('cy-agent-visible-menu',list);
  window.history.replaceState(null,'','/');
  jest.restoreAllMocks();
});

test('등록 경로에만 원본 기능을 연결하고 공통 화면 보기는 조회로 세지 않는다',()=>{
  const paths=Object.keys(sourceMap);
  expect(paths).toHaveLength(221);
  expect(paths.filter(p=>hasSheet(p,'read'))).toHaveLength(13);
  expect(paths.filter(p=>hasSheet(p,'read',true))).toHaveLength(45);
  expect(paths.filter(p=>hasSheet(p,'output',true)&&modeName(p,'output',true).includes('엑셀'))).toHaveLength(43);
  expect(hasSheet('/jeonkuk/site-registration','read',true)).toBe(true);
  expect(hasSheet('/site/management/closed','read')).toBe(true);
  expect(paths.filter(p=>hasSheet(p,'edit')).sort()).toEqual(['/memos','/todo']);
  expect(paths.filter(p=>!availableModes(p,perms).length)).toEqual([]);
  expect(hasLookup('/dashboard3')).toBe(false);
  expect(modeName('/dashboard3','read')).toBe('화면 보기');
  expect(availableModes('/custom/path',perms)).toEqual([]);
  expect(()=>sourceURL({...job,path:'/database/company-db?id=secret'})).toThrow();
  expect(sourceURL({...job,path:'/database/manpower-db?tab=offices'})).toBe('/database/manpower-db?tab=offices#cy-menu-add');
  const tabs=[{...company,path:'/database/manpower-db?newTab=1'},{...company,path:'/database/manpower-db'}];
  expect(findCurrent(tabs,tabs[1].path,'')).toBe(tabs[1]);
  expect(findCurrent(tabs,tabs[1].path,'?newTab=1')).toBe(tabs[0]);
});
test('모든 기능은 읽기와 메뉴 권한을 요구하고 편집과 출력은 따로 제한한다',()=>{
  const without=(p:Feature)=>perms.filter(f=>f!==p);
  expect(availableModes(memo.path,perms)).toEqual(modes);
  for(const field of ['read','menuActions','workHub','myChecklist'] as const)
    expect(availableModes(memo.path,without(field))).toEqual([]);
  expect(availableModes('/todo',without('myRequests'))).toEqual([]);
  expect(availableModes('/todo',without('save'))).toEqual(['read','output']);
  expect(availableModes('/todo',without('export'))).toEqual(['read','add','edit']);
  expect(availableModes('/site/management',perms)).toEqual(['read','output']);
});
test('원본이 모호할 때 자동 선택하지 않고 기존 화면 지시도 경로를 추론하지 않는다',()=>{
  const menus=[...links,{text:'문서',path:'/estimate/manage'},{text:'문서',path:'/estimate/detail-manage'}];
  expect(matchCommand('문서 등록해줘',menus).candidates).toHaveLength(2);
  expect(matchCommand('상세 견적서 출력해줘',menus)).toEqual({mode:'output',candidates:[menus[4]]});
  expect(matchCommand('여기서 수정해줘',menus,memo)).toEqual({mode:'edit',candidates:[memo]});
  expect(matchCommand('지금 삭제',menus,memo)).toEqual({mode:undefined,candidates:[]});
  expect(matchCommand('메모장 엑셀로 만들어줘',menus)).toEqual({mode:'output',candidates:[memo]});
});
test('서버 확인 중 메뉴가 사라지거나 서버가 다른 범위를 돌려주면 중단한다',async()=>{
  api.mockResolvedValueOnce({...job,allowed:true});
  const checking=verifyMenu(job);
  links=[memo];
  await expect(checking).rejects.toThrow(/접근/);
  await expect(verifyMenu(job)).rejects.toThrow(/접근/);
  expect(api).toHaveBeenCalledTimes(1);
  api.mockResolvedValueOnce({...sheet,rows:[result,result]}).mockResolvedValueOnce({...sheet,mode:'edit'});
  await expect(readSheet({path:memo.path,mode:'output'})).rejects.toThrow(/범위/);
  await expect(readSheet({path:memo.path,mode:'output'})).rejects.toThrow(/범위/);
});
test('엑셀은 원본의 표시 열만 포함하고 재조회 순서·버전·원본 변경을 차단한다',async()=>{
  expect(sheetTable(sheet)[1]).toEqual(['가상 준비','비공개','개인 메모','보통']);
  expect(sheetTable({...sheet,path:company.path})[0]).toEqual(['이름','상태','소속·구분']);
  expect(()=>matchSheet(sheet,{...sheet,proof:'new'})).toThrow(/바뀌/);
  expect(()=>matchSheet(sheet,{...sheet,rows:[{...result,version:'v2'}]})).toThrow(/바뀌/);
  expect(()=>matchSheet(sheet,{...sheet,rows:[]})).toThrow(/바뀌/);
  expect((await menuWorkbook(sheet)).size).toBeGreaterThan(100);
});
test('신규 메모는 검토·체크·승인 후 한 번 기록하고 원본 재조회까지 확인한다',async()=>{
  api.mockResolvedValueOnce({...sheet,mode:'add',rows:[]}).mockResolvedValueOnce({ticket:'T1',before:null,
    after:{title:result.title,priority:'medium'}}).mockResolvedValueOnce({record:result.id})
    .mockResolvedValueOnce({state:'saved',record:result.id}).mockResolvedValueOnce({state:'saved',record:result.id})
    .mockResolvedValueOnce({...sheet,mode:'add'});
  render(<MenuActionReview command="스마트 메모 등록해줘" features={perms} back={jest.fn()}/>);
  fireEvent.change(await screen.findByLabelText('제목'),{target:{value:result.title}});
  fireEvent.click(screen.getByRole('button',{name:'저장 전 검토'}));
  const save=await screen.findByRole('button',{name:'승인하고 등록'});
  expect(save).toBeDisabled();
  expect(api.mock.calls.map(r=>r[0])).toEqual(['menuRows','menuPreview']);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(save);
  fireEvent.click(save);
  expect(await screen.findByText(/등록 완료 · 원본 재조회 일치/,{}, {timeout:3500})).toBeInTheDocument();
  expect(api.mock.calls.map(r=>r[0])).toEqual(['menuRows','menuPreview','menuCommit','menuInspect','menuInspect','menuRows']);
  expect(api.mock.calls[2][1]).toMatchObject({ticket:'T1',confirmed:true,path:memo.path});
});
test('수정 승인 후 재조회가 일치하지 않으면 성공 메시지와 재승인 버튼을 지운다',async()=>{
  api.mockResolvedValueOnce({...sheet,mode:'edit'}).mockResolvedValueOnce({ticket:'T2',before:result,after:{title:'수정안',priority:'medium'}})
    .mockResolvedValueOnce({record:result.id}).mockResolvedValueOnce({state:'saved',record:result.id})
    .mockResolvedValueOnce({state:'saved',record:result.id}).mockResolvedValueOnce({...sheet,mode:'edit'});
  render(<MenuAbility link={memo} initial="edit" features={perms}/>);
  fireEvent.click(await screen.findByRole('button',{name:result.title+' 수정'}));
  fireEvent.change(screen.getByLabelText('제목'),{target:{value:'수정안'}});
  fireEvent.click(screen.getByRole('button',{name:'저장 전 검토'}));
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByRole('button',{name:'승인하고 수정'}));
  expect(await screen.findByRole('alert',{}, {timeout:3500})).toHaveTextContent('대조를 마치지 못했습니다');
  expect(screen.queryByRole('button',{name:'승인하고 수정'})).toBeNull();
  expect(screen.queryByText(/수정 완료/)).toBeNull();
});
function mockLayout(){
  jest.spyOn(HTMLElement.prototype,'getClientRects').mockImplementation(()=>({length:1} as DOMRectList));
}
test('등록 후보에서 숨김·비활성·제출·위험 동작을 제외하고 중복 및 변경을 구분한다',()=>{
  mockLayout();
  const {container}=render(<div>
    <button disabled>회사등록</button><div style={{opacity:0}}><button>회사등록</button></div><button hidden>회사등록</button>
    <form><button>회사등록</button></form><button aria-label="저장 및 전송">회사등록</button>
    <button>회사 등록</button><button>회사등록</button>
  </div>);
  const [row]=controlsFor(job,container);
  expect(row.unique).toBe(false);
  expect(canInvoke(job,row)).toBe(false);
  expect(canInvoke({...job,mode:'read'},{...row,label:'삭제',unique:true})).toBe(false);
  expect(sameControl(job,row,container)).toBe(true);
  row.button.disabled=true;
  expect(sameControl(job,row,container)).toBe(false);
  expect(controlsFor(job,container)[0].unique).toBe(true);
});
test('원본 양식 열기는 모델과 URL로 실행되지 않고 사용자 확인 후 권한을 다시 검사한다',async()=>{
  mockLayout();
  api.mockResolvedValue({...job,allowed:true});
  const open=jest.fn(),showSource=jest.fn();
  window.history.replaceState(null,'',sourceURL(job));
  render(<><main id="main-content"><button onClick={open}>회사 등록</button></main>
    <SourceActions pick={job} screen={{path:job.path,showSource}} canInspect={false}/></>);
  const panel=within(screen.getByRole('region',{name:'원본 등록'}));
  fireEvent.click(await panel.findByRole('button',{name:'회사 등록'}));
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(panel.getByRole('button',{name:'회사 등록 열기'}));
  await waitFor(()=>expect(open).toHaveBeenCalledTimes(1));
  expect(showSource).toHaveBeenCalledTimes(1);
  expect(api.mock.calls.map(r=>r[0])).toEqual(['menuCheck','menuCheck']);
});
test.each([false,true])('대화상자 제거가 끝난 뒤에만 원본을 한 번 실행한다. 다른 대화상자 %s',async other=>{
  mockLayout();
  api.mockResolvedValue({...job,allowed:true});
  const press=jest.fn(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  window.history.replaceState(null,'',sourceURL(job));
  function Panel(){
    const [open,show]=React.useState(true);
    return <><main id="main-content"><button onClick={press}>회사 등록</button></main>
      {open?<dialog open><SourceActions pick={job} screen={{path:job.path,showSource:()=>show(false)}} canInspect={false}/></dialog>:
        other?<dialog open>다른 대화상자</dialog>:null}</>;
  }
  render(<Panel/>);
  const panel=within(screen.getByRole('region',{name:'원본 등록'}));
  fireEvent.click(await panel.findByRole('button',{name:'회사 등록'}));
  fireEvent.click(panel.getByRole('button',{name:'회사 등록 열기'}));
  await waitFor(()=>expect(screen.queryByRole('region',{name:'원본 등록'})).toBeNull());
  expect(press).toHaveBeenCalledTimes(other?0:1);
});
test('증명서 대상을 선택하기 전에는 출력 없이 원본으로 이동할 수 있다',async()=>{
  mockLayout();
  const pick:MenuPick={path:'/hr/certificate',mode:'output'};
  window.history.replaceState(null,'',sourceURL(pick));
  api.mockResolvedValue({...pick,allowed:true});
  const showSource=jest.fn(),print=jest.fn();
  render(<><main id="main-content"><input aria-label="대상 검색"/><button disabled onClick={print}>재직증명서 인쇄/PDF 저장</button></main>
    <SourceActions pick={pick} screen={{path:pick.path,showSource}} canInspect={false}/></>);
  fireEvent.click(await screen.findByRole('button',{name:'원본에서 출력 대상 선택'}));
  await waitFor(()=>expect(showSource).toHaveBeenCalledWith(screen.getByLabelText('대상 검색')));
  expect(print).not.toHaveBeenCalled();
});
test('화면 안내는 실제로 보이는 구역으로만 이동하고 버튼을 대신 누르지 않는다',async()=>{
  mockLayout();
  expect(Object.keys(landmarks)).toHaveLength(10);
  expect(Object.keys(landmarks).every(key=>Object.hasOwn(sourceMap,key))).toBe(true);
  const pick:MenuPick={path:'/jeonkuk/status-management',mode:'read'};
  links.push({text:'상태관리',path:pick.path});
  window.history.replaceState(null,'',sourceURL(pick));
  api.mockResolvedValue({...pick,allowed:true});
  const showSource=jest.fn(),press=jest.fn();
  render(<><main id="main-content"><button onClick={press}>팀 관리</button>
    <button onClick={press}>회사 관리</button><button hidden>현장 관리</button></main>
    <SourceActions pick={pick} screen={{path:pick.path,showSource}} canInspect={false}/></>);
  const button=within(screen.getByRole('main')).getByRole('button',{name:'회사 관리'});
  const panel=within(screen.getByRole('region',{name:'원본 조회'}));
  fireEvent.click(await panel.findByRole('button',{name:'회사 관리'}));
  await waitFor(()=>expect(showSource).toHaveBeenCalledWith(button));
  expect(screen.queryByRole('button',{name:'현장 관리'})).toBeNull();
  expect(press).not.toHaveBeenCalled();
});
