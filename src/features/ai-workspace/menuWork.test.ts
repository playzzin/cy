import { MENU_PATHS } from '../../constants/menuPaths';
import {contextualRequest,findCurrent,relatedIds,safeMenuPath,visibleMenus} from './menuWork';
import {inspectionMode,inspectScreen} from './screenInspection';
import {sourceMap} from './menuSourceMap';

test('통합메뉴 경로는 등록된 탭을 보존하고 46개 전용 업무와 공통 메뉴 기능을 구분한다',()=>{
  const paths=Array.from(new Set(Object.values(MENU_PATHS)));
  expect(paths.length).toBeGreaterThan(200);
  expect(paths.filter(path=>!safeMenuPath(path))).toEqual([]);
  const tasks=new Set([...paths,'/reports/ai-workspace','/manpower/team-account-approvals','/support/expense-claim-input']
    .flatMap(path=>relatedIds(path)));
  // A47 is rendered as the menu controls themselves, not a duplicate suggestion card.
  expect(Object.keys(sourceMap)).toHaveLength(221);
  expect(tasks.has('A47')).toBe(false);
  expect(Array.from(tasks).sort()).toEqual(Array.from({length:46},(_,i)=>'A'+String(i+1).padStart(2,'0')));
  expect(relatedIds('/custom/new')).toEqual([]);
});
test('현재 사용자 메뉴의 실제 경로만 받으며 같은 목록의 일보 탭을 구분한다',()=>{
  const paths=['//other.test','https://other.test/a','/relative/../secret','/bad\\host','/a?submit=1','/a?tab=1&tab=2',
    '/a#private','/a%2f/host','/a?account=foo',['javascript','bad'].join(':'),'/reports/daily','/reports/daily?tab=list',
    '/reports/daily?tab=list','/reports/daily?tab=input'];
  const add=(event:Event)=>(event as CustomEvent).detail.push(...paths.map(path=>({text:'일보',path})));
  window.addEventListener('cy-agent-visible-menu',add);
  try{
    const routes=visibleMenus();
    expect(routes.map(r=>r.path)).toEqual(['/reports/daily','/reports/daily?tab=list','/reports/daily?tab=input']);
    expect(findCurrent(routes,'/reports/daily','?id=secret&tab=input')?.path).toBe('/reports/daily?tab=input');
    expect(findCurrent(routes,'/reports/daily','?tab=other')?.path).toBe('/reports/daily');
  }finally{window.removeEventListener('cy-agent-visible-menu',add);}
});
test('현재 메뉴 지시에는 고정된 업무명과 지원 방향만 보완한다',()=>{
  const cmd='여기서 지난달 엑셀로';
  for(const [suffix,expected] of [['','외부지원간곳'],['-incoming','외부지원 받은 곳'],['-internal','내부지원간곳'],['-internal-incoming','내부지원 받은 곳']]){
    expect(contextualRequest(cmd,'/payroll/support-team'+suffix)).toBe(expected+' 노무내역서 지난달 엑셀로');
  }
  for(const text of ['여기서 이전 조건','여기서 지난달 정산','팀 정산','여기서 승인해줘','이 화면에서 표 집계해줘','그중 1팀만'])
    expect(contextualRequest(text,'/payroll/support-team')).toBe(text);
  expect(contextualRequest(cmd,'/admin')).toBe(cmd);
  expect(contextualRequest('이 화면에서 기한 확인','/todo')).toBe('내가 요청한 할 일 기한 확인');
  expect(contextualRequest('여기서 12월 1팀 근거 대조','/payroll/team-settlement')).toBe('확정 정산 12월 1팀 근거 대조');
  expect(contextualRequest('이 화면에서 어제 누락 확인','/reports/daily')).toBe('일보 어제 누락 확인');
});
const build=(html:string)=>{
  document.body.innerHTML='<main id="source">'+html+'</main><section><input required /></section>';
  jest.spyOn(HTMLElement.prototype,'getClientRects').mockReturnValue([{width:32}] as any);
  return document.getElementById('source')!;
};
afterEach(()=>{jest.restoreAllMocks();document.body.innerHTML='';});
test('표의 보이는 금액과 공수만 정확히 집계하고 합계 행, 계좌, 숨은 행을 제외한다',()=>{
  const root=build('<table><thead><tr><th>이름</th><th>공수</th><th>금액(원)</th><th>계좌</th></tr></thead><tbody>'+
    '<tr><td>가상 갑</td><td>0.1</td><td>690,000원</td><td>123456789</td></tr>'+
    '<tr><td>가상 을</td><td>0.2</td><td>-5,000</td><td>123456789</td></tr>'+
    '<tr hidden><td>제외</td><td>7</td><td>100</td><td>1</td></tr>'+
    '<tr><td>합 계</td><td>0.3</td><td>685,000</td><td>0</td></tr></tbody></table>');
  const result=inspectScreen(root,'table','');
  expect(result.items[0]).toContain('공수 0.3공수');
  expect(result.items[0]).toContain('금액 685,000원');
  expect(result.items[0]).not.toMatch(/가상|123456|계좌/);
  expect(result.targets).toHaveLength(1);
});
test('모호한 금액·잘못된 구분자·입력 중·병합·가상 표의 숫자를 확정액처럼 합치지 않는다',()=>{
  const table=(value:string)=>'<table><tr><th>금액</th></tr><tr><td>10</td></tr><tr><td>'+value+'</td></tr></table>';
  const root=build(table('—')+table('<input value="9"/>')+table('1,21')+table('2').replace('<td>','<td colspan="2">')+
    '<div role="grid"></div>');
  const items=inspectScreen(root,'table','').items;
  expect(items).toHaveLength(5);
  items.forEach(v=>expect(v).toContain('보류'));
});
test('상태별 건수는 허용한 상태만 구분하고 미확인 텍스트와 조회 대기 행은 공개하지 않는다',()=>{
  const root=build('<table><tr><th>처리 상태</th></tr><tr><td>승인 대기</td></tr><tr><td>승인대기</td></tr><tr><td>가상 정보</td></tr></table>'+
    '<table><tr><td colspan="3">자료가 없습니다</td></tr></table>');
  expect(inspectScreen(root,'table','').items).toEqual(['표 1 · 표시 행 3개 · 승인대기 2건 · 기타 1건','표 2 · 데이터 행 없음 또는 조회 대기']);
});
test('점검은 화면 외부·비밀번호·숨김·비활성 필드를 무시하고 입력값과 버튼을 조작하지 않는다',()=>{
  const root=build('<button>조회</button><input required type="password"/><input required value="테스트"/>'+
    '<input required disabled/><select required><option value="">선택</option></select><p hidden><input required/></p>');
  const go=jest.fn();root.querySelector('button')!.onclick=go;
  const r=inspectScreen(root,'required','');
  expect(r.items).toEqual(['필수 입력 2칸 · 누락 1칸']);
  expect(r.targets[0].element.tagName).toBe('SELECT');
  expect(inspectScreen(root,'find','이 화면에서 “조회” 찾아줘').targets[0].element.tagName).toBe('BUTTON');
  expect(go).not.toHaveBeenCalled();
  expect(root.querySelectorAll('input')[1].value).toBe('테스트');
  expect(inspectionMode('이 화면에서 자동 승인해줘')).toBe('blocked');
  expect(inspectionMode('지난달 팀별 공수 조회')).toBeUndefined();
});
