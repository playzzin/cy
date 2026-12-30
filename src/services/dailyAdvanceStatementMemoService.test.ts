import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { dailyAdvanceStatementMemoService } from './dailyAdvanceStatementMemoService';

jest.mock('../config/firebase', () => ({ db: { projectId: 'demo-memo' } }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  getDocFromServer: jest.fn(),
  serverTimestamp: jest.fn(),
  runTransaction: jest.fn(),
}));

describe('기존 팀 청구메모 원본 판별', () => {
  const load = () => dailyAdvanceStatementMemoService.loadTeamMemo('2026-12', '가상팀/A');
  const read = getDocFromServer as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    (doc as jest.Mock).mockReturnValue('team-ref');
  });

  it('선택 월과 인코딩한 팀 경로 한 건만 서버에서 확인한다', async () => {
    const memo = '  가상 자료\n두 번째 줄  ';
    read.mockResolvedValueOnce({ exists: () => true, data: () => ({ memo }) });
    await expect(load()).resolves.toEqual({ status: 'present', memo });
    expect(doc).toHaveBeenCalledWith(
      { projectId: 'demo-memo' }, 'daily_advance_statement_memos', '2026-12', 'teams', encodeURIComponent('가상팀/A'),
    );
    expect(read).toHaveBeenCalledWith('team-ref');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('팀 문서가 없으면 다른 월이나 작업자 메모로 대체하지 않는다', async () => {
    read.mockResolvedValueOnce({ exists: () => false });
    await expect(load()).resolves.toEqual({ status: 'missing' });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ memo: '' }, 'empty'],
    [{ memo: '  \n\t' }, 'empty'],
    [{}, 'invalid'],
    [{ memo: null }, 'invalid'],
    [{ memo: 7 }, 'invalid'],
  ])('문서의 내용 %p를 %s 상태로 구별한다', async (data, status) => {
    read.mockResolvedValueOnce({ exists: () => true, data: () => data });
    await expect(load()).resolves.toEqual({ status });
  });

  it('조회 오류를 문서 없음으로 바꾸지 않는다', async () => {
    read.mockRejectedValueOnce(new Error('offline'));
    await expect(load()).rejects.toThrow('offline');
  });
});

describe('팀 청구메모 등록·수정·삭제', () => {
  const service = dailyAdvanceStatementMemoService;
  const month = '2026-12';
  const teamKey = '가상팀/A';
  const snapshot = (memo?: unknown, nanos = 1) => ({
    exists: () => memo !== undefined,
    data: () => ({ memo, updatedAt: { seconds: 42, nanoseconds: nanos } }),
  });
  const tx = { get: jest.fn(), set: jest.fn() };
  const load = (memo?: unknown) => {
    (getDocFromServer as jest.Mock).mockResolvedValueOnce(snapshot(memo));
    return service.loadTeamMemo(month, teamKey);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (doc as jest.Mock).mockReturnValue('team-ref');
    (serverTimestamp as jest.Mock).mockReturnValue('server-time');
    (runTransaction as jest.Mock).mockImplementation((_db, work) => work(tx));
  });

  it.each([undefined, '', '  ', '수정 전'])('원본 %p에 입력한 줄바꿈을 유지하고 해당 팀 문서만 갱신한다', async original => {
    const expected = await load(original);
    tx.get.mockResolvedValueOnce(snapshot(original));
    const memo = '  첫 줄\n둘째 줄  ';
    await expect(service.saveTeamMemo(month, teamKey, memo, expected)).resolves.toBe(true);
    expect(doc).toHaveBeenLastCalledWith(
      { projectId: 'demo-memo' }, 'daily_advance_statement_memos', month, 'teams', encodeURIComponent(teamKey),
    );
    expect(tx.get).toHaveBeenCalledWith('team-ref');
    expect(tx.set).toHaveBeenCalledTimes(1);
    expect(tx.set).toHaveBeenCalledWith('team-ref', { memo, updatedAt: 'server-time' }, { merge: true });
  });

  it('삭제는 확인한 기존 팀 메모만 비우고 빈 문서에는 삭제를 수행하지 않는다', async () => {
    const expected = await load('삭제 전');
    tx.get.mockResolvedValueOnce(snapshot('삭제 전'));
    await expect(service.deleteTeamMemo(month, teamKey, expected)).resolves.toBe(true);
    await expect(service.deleteTeamMemo(month, teamKey, await load(''))).resolves.toBe(false);
    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect(tx.set).toHaveBeenCalledTimes(1);
    expect(tx.set).toHaveBeenCalledWith('team-ref', { memo: '', updatedAt: 'server-time' }, { merge: true });
  });

  it('등록 도중 생성된 팀 문서와 형식이 깨진 문서를 덮어쓰지 않는다', async () => {
    const missing = await load();
    for (const changed of ['다른 입력', '', 7]) {
      tx.get.mockResolvedValueOnce(snapshot(changed));
      await expect(service.saveTeamMemo(month, teamKey, '등록', missing)).resolves.toBe(false);
    }
    expect(tx.set).not.toHaveBeenCalled();
  });

  it('수정·삭제 직전의 내용 변경, 삭제, 같은 내용 재등록을 모두 차단한다', async () => {
    const expected = await load('원본');
    for (const changed of [snapshot('다른 내용'), snapshot(), snapshot(''), snapshot('원본', 2)]) {
      tx.get.mockResolvedValueOnce(changed).mockResolvedValueOnce(changed);
      await expect(service.saveTeamMemo(month, teamKey, '수정', expected)).resolves.toBe(false);
      await expect(service.deleteTeamMemo(month, teamKey, expected)).resolves.toBe(false);
    }
    expect(tx.set).not.toHaveBeenCalled();
  });

  it('공백 저장·길이 초과·잘못된 기준은 쓰지 않고 3,000자는 허용한다', async () => {
    const expected = await load('원본');
    for (const invalid of ['', '  \n', '가'.repeat(3001)]) {
      await expect(service.saveTeamMemo(month, teamKey, invalid, expected)).rejects.toThrow();
    }
    await expect(service.saveTeamMemo(month, teamKey, '입력', await load(5))).rejects.toThrow();
    await expect(service.saveTeamMemo('2026-13', teamKey, '입력', expected)).rejects.toThrow();
    await expect(service.deleteTeamMemo(month, 'unresolved:임시', expected)).rejects.toThrow();
    expect(runTransaction).not.toHaveBeenCalled();
    tx.get.mockResolvedValueOnce(snapshot('원본'));
    await expect(service.saveTeamMemo(month, teamKey, '가'.repeat(3000), expected)).resolves.toBe(true);
  });
});
