import React,{useState} from 'react';
import '@testing-library/jest-dom';
import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {DriveCatalog} from './DriveCatalog';
import SurfaceDrive from './SurfaceDrive';
import {editors,openControl,stage} from './surfaceControls';
import {here,Trip} from './driveState';
import {hubRequest} from './workHubModel';

jest.mock('./workHubModel',()=>({hubRequest:jest.fn()}));
jest.mock('./menuCommands',()=>({verifyMenu:jest.fn(),checkVisible:jest.fn()}));
jest.mock('./driveState',()=>({...jest.requireActual('./driveState'),here:jest.fn(),finishDrive:jest.fn()}));
const api=hubRequest as jest.Mock;
const trip:Trip={id:'qa',owner:'test',origin:'/reports/ai-workspace',mode:'add',model:'test',label:'자재 마스터',
  path:'/materials/master',ticket:'virtual',query:'',expires:Date.now()+600000,captions:['규격','단위','품명','분류','비고','제목'],
  surface:{q:'자재 마스터에 규격 값칸1 단위 값칸2 추가',slots:['가상-12','SET'],target:-1}};
const fields=[{label:'규격',value:'가상-12'},{label:'단위',value:'SET'}];
const submit=jest.fn(),onChange=jest.fn();
function Original(){
  const [spec,setSpec]=useState(''),[unit,setUnit]=useState('EA');
  return <main id="main-content"><form aria-label="가상 원본" onSubmit={e=>{e.preventDefault();submit(spec,unit);}} data-cy-editor="add">
    <label>규격<input required value={spec} onChange={e=>{onChange();setSpec(e.target.value);}}/></label>
    <input hidden disabled aria-label="비고" />
    <input aria-label="단위" value={unit} onChange={e=>{onChange();setUnit(e.target.value);}}/>
    <input aria-label="전화번호" defaultValue="" />
    <button type="submit">저장</button>
  </form><SurfaceDrive trip={trip}/></main>;
}
const panel=()=>within(screen.getByRole('complementary'));
const button=(name:string)=>panel().findByRole('button',{name});
const mount=async()=>{render(<Original/>);await button('저장 전 검토');};
beforeAll(()=>{
  Object.defineProperty(globalThis,'crypto',{configurable:true,value:require('crypto').webcrypto});
  Object.defineProperty(globalThis,'TextEncoder',{configurable:true,value:require('util').TextEncoder});
});
beforeEach(()=>{
  jest.resetAllMocks();
  jest.spyOn(HTMLElement.prototype,'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  (here as jest.Mock).mockReturnValue(true);
  api.mockImplementation(async(action,p)=>{
    if(action==='surfaceMatch')return {match:'match',fields};
    if(action==='surfaceReview')return {review:'new'};
    if(action==='surfaceApprove')return {approved:true,review:p.review,verify:true};
    if(action==='surfaceCheck')return {state:'matched'};
    return {};
  });
});
afterEach(()=>jest.restoreAllMocks());
test('원본 입력은 미리보기로만 보이고 원본 직접 저장·자동 입력 이벤트는 승인 전까지 차단한다',async()=>{
  await mount();
  const form=within(screen.getByRole('main'));
  expect(form.getByLabelText('규격')).toHaveValue('가상-12');
  expect(form.getByLabelText('단위')).toHaveValue('SET');
  expect(api.mock.calls[0][1].labels).toEqual(['규격','단위']);
  fireEvent.click(form.getByRole('button',{name:'저장'}));
  fireEvent.submit(form.getByRole('form'));
  fireEvent.click(await button('저장 전 검토'));
  await button('승인하고 저장');
  expect(onChange).not.toHaveBeenCalled();expect(submit).not.toHaveBeenCalled();
  fireEvent.click(await button('다시 편집'));
  await button('저장 전 검토');
  expect(api).toHaveBeenCalledWith('surfaceReset',expect.objectContaining({review:'new'}));
  fireEvent.change(panel().getByLabelText('단위'),{target:{value:'BOX'}});
  fireEvent.click(await button('저장 전 검토'));
  const go=await button('승인하고 저장');
  fireEvent.click(go);fireEvent.click(go);
  await waitFor(()=>expect(submit).toHaveBeenCalledWith('가상-12','BOX'));
  expect(submit).toHaveBeenCalledTimes(1);
  await panel().findByText(/저장 완료/);
  expect(api.mock.calls.filter(([action])=>action==='surfaceApprove')).toHaveLength(1);
});
test('검토 취소 시 원래 값으로 복귀하고 원본 변경 이벤트를 만들지 않는다',async()=>{
  await mount();
  fireEvent.click(await button('저장 전 검토'));await button('승인하고 저장');
  fireEvent.click(await button('취소'));
  expect(within(screen.getByRole('main')).getByLabelText('단위')).toHaveValue('EA');
  expect(onChange).not.toHaveBeenCalled();expect(submit).not.toHaveBeenCalled();
  expect(api).toHaveBeenCalledWith('surfaceCancel',{path:trip.path,ticket:trip.ticket});
});
test('검토 도중 원본 충돌은 이전 비교값을 지우고 새 검토를 기다린다',async()=>{
  await mount();
  api.mockRejectedValueOnce(Object.assign(Error('다른 창에서 변경됨'),{code:'functions/aborted'}));
  fireEvent.click(await button('저장 전 검토'));
  expect(await button('양식 다시 찾기')).toBeEnabled();
  expect(panel().queryByText(/비어 있음/)).not.toBeInTheDocument();
  expect(within(screen.getByRole('main')).getByLabelText('단위')).toHaveValue('EA');
  expect(submit).not.toHaveBeenCalled();
});
test('검토 후 다른 필드가 변경되면 기존 승인 중단',async()=>{
  await mount();
  fireEvent.click(await button('저장 전 검토'));
  const go=await button('승인하고 저장');
  fireEvent.change(screen.getByLabelText('전화번호'),{target:{value:'변경'}});
  fireEvent.click(go);
  await panel().findByRole('alert');
  expect(submit).not.toHaveBeenCalled();
  expect(api.mock.calls.map(([action])=>action)).not.toContain('surfaceApprove');
});
test('응답을 기다리는 동안 화면을 벗어나면 저장하지 않는다',async()=>{
  await mount();
  fireEvent.click(await button('저장 전 검토'));
  const go=await button('승인하고 저장');
  api.mockImplementationOnce(async()=>{(here as jest.Mock).mockReturnValue(false);return {approved:true,review:'new',verify:true};});
  fireEvent.click(go);
  await panel().findByRole('alert');
  expect(api).toHaveBeenCalledWith('surfaceApprove',expect.objectContaining({confirmed:true}));
  expect(submit).not.toHaveBeenCalled();
});
test('메뉴에 등록된 일반 대화상자의 표시된 고유 필드만 이용하고 전송·숨김·중복을 제외한다',()=>{
  render(<main id="main-content"><section role="dialog">
    <input aria-label="품명"/><input aria-label="품명"/>
    <input aria-label="제목" hidden/><input aria-label="비고" readOnly/>
    <label>규격<input /></label><select aria-label="분류"><option>A</option><option>B</option></select>
    <button type="button">등록</button><button type="button">발송</button>
  </section></main>);
  const generic={...trip,path:'/support/expense-claim-input'};
  const [editor]=editors(generic);
  expect(editor.fields.map(f=>f.label)).toEqual(['규격','분류']);
  expect(()=>stage(editor,trip,[{label:'품명',value:'가상-12'}])).toThrow();
  const draft=stage(editor,trip,[fields[0]]);
  expect(()=>draft.preview([{label:'규격',value:'=123'}])).toThrow();
  draft.cancel();
  expect(screen.getByLabelText('규격')).toHaveValue('');
});
test('같은 규격이 두 행에 있을 때 임의로 수정하지 않는다',()=>{
  const editing:Trip={...trip,mode:'edit',surface:{...trip.surface!,target:0}};
  const row=(id:string)=><div key={id} data-material-row={id}><span>가상-12</span>
    <button data-inline-trigger="spec">가상-12</button><button title="수정"/></div>;
  const {rerender}=render(<main id="main-content">{row('a')}{row('b')}</main>);
  expect(openControl(editing)).toBeUndefined();
  rerender(<main id="main-content">{row('a')}</main>);
  expect(openControl(editing)).toHaveTextContent('가상-12');
});
test('별도 필수 선택이 있는 경우 먼저 멈추고 재탐색 후에만 입력한다',async()=>{
  const original=(missing:boolean)=><main id="main-content"><form data-cy-editor="add"
    data-cy-manual={missing?'청구팀':undefined}>
    <input aria-label="규격"/><input aria-label="단위"/><button type="submit">등록</button>
  </form><SurfaceDrive trip={trip}/></main>;
  const {rerender}=render(original(true));
  expect(await screen.findByRole('alert')).toHaveTextContent('청구팀');
  expect(api).not.toHaveBeenCalled();
  rerender(original(false));
  fireEvent.click(await button('양식 다시 찾기'));
  await button('저장 전 검토');
  expect(api).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole('main')).getByLabelText('규격')).toHaveValue('가상-12');
});
test('역할별 메뉴에 등록된 경로만 검색하고 선택은 요청문만 채운다',async()=>{
  const visible=(e:Event)=>(e as CustomEvent).detail.push(
    {text:'자재 마스터',path:'/materials/master',group:'자재'},
    {text:'숨겨진 경로',path:'/not-in-source-map'},
    {text:'잘못된 링크',path:'https://example.org'},
    {text:'현장 등록',path:'/jeonkuk/site-registration'});
  window.addEventListener('cy-agent-visible-menu',visible);
  try{
    const fill=jest.fn();
    render(<DriveCatalog fill={fill} busy={false}/>);
    fireEvent.click(screen.getByText('전체 메뉴에서 찾기'));
    const material=await screen.findByRole('button',{name:/자재 마스터/});
    expect(screen.getByRole('status')).toHaveTextContent('2개 중 2개');
    fireEvent.change(screen.getByLabelText('조작할 메뉴 이름'),{target:{value:'자재'}});
    expect(screen.getByRole('status')).toHaveTextContent('2개 중 1개');
    fireEvent.click(material);
    expect(fill).toHaveBeenCalledWith('자재 마스터 화면 열어줘');
    expect(api).not.toHaveBeenCalled();
  }finally{window.removeEventListener('cy-agent-visible-menu',visible);}
});
test('필드가 불명확한 양식, 임의 제출 URL과 자격 증명 양식은 사용하지 않는다',()=>{
  render(<main id="main-content">
    <form action="/outside"><input aria-label="규격"/><button>등록</button></form>
    <form><input aria-label="규격"/><input type="password"/><button>등록</button></form>
    <form><input aria-label="규격"/><button>등록</button><button>저장</button></form>
  </main>);
  expect(editors(trip)).toHaveLength(0);
});
