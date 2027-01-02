import { act, fireEvent, screen } from '@testing-library/react';
import { period } from './reports.mjs';

// Exercise the real account policy, listeners and React screen with no network.
const mockTeam = jest.fn(), mockGemini = jest.fn(), mockListen = jest.fn(), mockWhere=jest.fn(), mockOrder=jest.fn();
const mockAuth = { currentUser: { uid: 'fixture' } };
jest.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
jest.mock('firebase/auth', () => ({
  initializeAuth: () => mockAuth,
  signInWithEmailAndPassword: async () => ({ user: mockAuth.currentUser }),
}));
jest.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_, key) => key === 'getTeamScopedData' ? mockTeam : mockGemini,
}));
jest.mock('firebase/firestore', () => ({
  initializeFirestore: () => ({}), memoryLocalCache: () => ({}),
  doc: (_, path) => path, collection: (_, path) => path, query: path => path,
  where: (...args) => mockWhere(...args), orderBy:(...args)=>mockOrder(...args), limit: () => ({}), onSnapshot: (...args) => mockListen(...args),
}));
global.CY_READ_CONFIG = {};
const { watchAccess, watchReports, watchWorkSource } = require('./live.mjs');

let profile, menu;
const snapshot = data => ({ exists: () => true, data: () => data, metadata: { fromCache: false } });
beforeEach(() => {
  profile = { status: 'active', position: 'pos_current', accountType: 'worker' };
  menu = { admin: { positionConfig: [{ id: 'current', name: 'DEV' }] },
    pos_current: { menu: [{ path: '/reports/daily' }] } };
  mockListen.mockImplementation((path, options, next, fail) => {
    if (path === 'users') next(snapshot(profile));
    else if (path === 'settings') next(snapshot(menu));
    else fail({ code: 'permission-denied' });
    return () => {};
  });
});
function accessForUser() {
  let access;
  const unsubscribe = watchAccess('fixture', next => { access = next; });
  unsubscribe();
  return access;
}

test.each([
  ['DEV', { accountType: 'worker' }, false],
  ['DEV', { role: '일반' }, false],
  ['사무실직원', { role: '팀장' }, false],
  ['팀장', { accountType: 'user' }, true],
  ['작업자', { role: 'worker' }, true],
  ['반장', { accountType: 'user' }, true],
])('select the ERP read path before querying for %s %j', (name, patch, scoped) => {
  menu.admin.positionConfig[0].name = name;
  Object.assign(profile, patch);
  expect(accessForUser().scoped).toBe(scoped);
});

test('diagnostics require a visible administrative menu and never unlock additional sources',()=>{
  expect(accessForUser().diagnostics).toBe(false);
  menu.pos_current.menu.push({path:'/admin/menu-manager',hidden:true});
  expect(accessForUser().diagnostics).toBe(false);
  menu.pos_current.menu[1].hidden=false;
  const active=accessForUser();
  expect(active.diagnostics).toBe(true);
  expect(active.paths).not.toContain('/admin/gemini-usage-logs');
  menu.admin.positionConfig[0].name='팀장';profile.accountType='user';
  expect(accessForUser().diagnostics).toBe(false);
});

test('neither disabled profiles nor hidden menus can grant DEV access', () => {
  profile.status = 'suspended';
  expect(accessForUser().error).toBeTruthy();
  profile.status = 'active';
  menu.pos_current.menu[0].hidden = true;
  expect(accessForUser().error).toBeTruthy();
});

test('a rejected team request never falls back to a whole-office listener', async () => {
  menu.admin.positionConfig[0].name = '팀장';
  mockTeam.mockRejectedValue({ code: 'functions/permission-denied' });
  let stop;
  const result = await new Promise(resolve => { stop = watchReports(accessForUser(), period('지난달'), resolve); });
  stop();
  expect(result.error).toMatch(/소속 팀과 작업자/);
  expect(mockListen.mock.calls.map(([path]) => path)).toEqual(['users', 'settings']);
  expect(mockTeam).toHaveBeenCalledTimes(1);
});

test('a failed question shows one warning, keeps its period and retries without Gemini', async () => {
  menu.pos_current.menu.push({path:'/support/vehicles'});
  const plan = { action: 'read', view: 'team', rank: 'none', order: 'none', metric: 'units', selection: 'keep', bills: [] };
  mockGemini.mockResolvedValue({ data: { candidates: [
    { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(plan) }] } },
  ] } });
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  const rootSpy = jest.spyOn(require('react-dom/client'), 'createRoot');
  act(() => { require('./main.jsx'); });
  try {
    fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'fixture@example.org' } });
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'fixture' } });
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    fireEvent.click(await screen.findByRole('button',{name:'출역일보 열기'}));
    await screen.findByText(/현재 직책으로 운영 일보 조회가 거절/);
    fireEvent.change(screen.getByLabelText('조회할 내용'), { target: { value: '이번 달 팀별 공수 보여줘' } });
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await screen.findByRole('button', { name: '새로고침' });
    expect(screen.getByLabelText('월 선택').value).toBe(period('이번달').from.slice(0, 7));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText(/이전 조회 조건|Gemini 조회 완료/)).toBeNull();
    mockListen.mockImplementationOnce((path, options, next) => {
      expect(path).toBe('daily_reports');
      next({ metadata: { fromCache: false }, docs: [
        { id: 'r', data: () => ({ date: period('이번달').from, totalManDay: 1, teamName: '가상팀' }) },
      ] });
      return () => {};
    });
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    await screen.findByText(/Gemini 조회 완료/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('가상팀')).toBeTruthy();
    const ask=text=>{
      fireEvent.change(screen.getByLabelText('조회할 내용'),{target:{value:text}});
      fireEvent.click(screen.getByRole('button',{name:'조회'}));
    };
    mockListen.mockImplementation((path,options,next)=>{
      const docs=path==='vehicles'?[{id:'v',data:()=>({type:'LEASE',name:'가상 차량',contract:{monthlyFee:260000}})}]:[];
      next({metadata:{fromCache:false},docs});
      return ()=>{};
    });
    ask('차량 리스비 변경안');
    await screen.findByLabelText('대상 차량');
    ask('첫 번째 차량 선택해줘');
    ask('리스비를 30만원으로 계산해줘');
    await screen.findByText('40,000');
    ask('시작 월만 다음 달로 바꿔줘');
    expect(screen.getByText('40,000')).toBeTruthy();
    ask('그중 몇 건이야?');
    expect(screen.getByText('결과 행 수')).toBeTruthy();
    ask('원래 표 보여줘');
    expect(screen.getByText('40,000')).toBeTruthy();
    ask('세 번째 차량 선택해줘');
    expect(screen.getByRole('alert').textContent).toMatch(/순번/);
    expect(screen.queryByText('엑셀 다운로드')).toBeNull();
    const before=mockListen.mock.calls.length;
    ask('11월 지원 간 곳과 온 곳의 노무를 팀 기준으로 나눈 표가 필요해 엑셀과 PDF로 만들어줘');
    expect(screen.getByText(/외부지원과 내부지원은 조회 원장이 다릅니다/)).toBeTruthy();
    fireEvent.click(screen.getByText(/11월 외부지원 간 곳과 온 곳을 팀별로/));
    expect(screen.getByLabelText('조회할 내용').value).toBe('11월 외부지원 간 곳과 온 곳을 팀별로 분리해줘 엑셀과 PDF로');
    expect(mockListen).toHaveBeenCalledTimes(before);
    expect(mockGemini).toHaveBeenCalledTimes(1);
    expect(mockTeam).not.toHaveBeenCalled();
  } finally {
    act(() => rootSpy.mock.results[0].value.unmount());
    rootSpy.mockRestore();
    root.remove();
  }
});

test('permission changes query the indexed ISO period, invoices and photos use their native fields',()=>{
  const access={...accessForUser(),paths:['/admin/permission-change-logs','/payroll/taxinvoice/issue-list','/materials/transactions']};
  const range={from:'2026-12-01',to:'2026-12-31'};
  mockWhere.mockClear();mockListen.mockClear();
  for(const k of ['audit','invoices','photos'])watchWorkSource(access,k,range,()=>{})();
  expect(mockListen.mock.calls.map(([path])=>path)).toEqual(['audit_logs','tax_invoice_issues','materialPhotoBatches']);
  expect(mockWhere.mock.calls).toEqual([
    ['category','==','PERMISSION'],['timestamp','>=','2026-11-30T15:00:00.000Z'],['timestamp','<','2026-12-31T15:00:00.000Z'],
    ['yearMonth','==','2026-12'],['transactionDate','>=',range.from],['transactionDate','<=',range.to],
  ]);
  expect(mockOrder).toHaveBeenCalledWith('timestamp','desc');
});

test('Gemini incomplete, hidden and malformed responses fail closed with a precise non-sensitive reason',async()=>{
  const {askGemini}=require('./live.mjs');
  const invoke=(finishReason,text)=>{
    mockGemini.mockResolvedValueOnce({data:{candidates:[{finishReason,content:{parts:[{thought:true,text:'secret'}, {text}]}}]}});
    return askGemini('fixture',{},new AbortController().signal);
  };
  await expect(invoke('MAX_TOKENS','{}')).rejects.toThrow(/길이 제한/);
  await expect(invoke('OTHER','{}')).rejects.toThrow(/끝내지/);
  await expect(invoke('STOP','')).rejects.toThrow(/비어/);
  await expect(invoke('STOP','x'.repeat(1600))).rejects.toThrow(/길이/);
  for(const text of ['["x"]','{"x":','{"x":"a"} {"x":"b"}','answer {"x":"a"}']){
    await expect(invoke('STOP',text)).rejects.toThrow(/JSON/);
  }
  await expect(invoke('STOP','```json\n{"first":["S041"],"next":["S041"]}\n```')).resolves.toEqual({first:['S041'],next:['S041']});
});
