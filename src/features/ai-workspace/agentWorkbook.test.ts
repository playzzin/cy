import { verifyAgentWorkbook } from './agentWorkbook';
import { callAgent } from './AgentAccess';
import type { LaborStatementDocument } from '../../pages/payroll/utils/laborStatementWorkbook';

jest.mock('./AgentAccess', () => ({ callAgent: jest.fn() }));
jest.mock('../../config/firebase', () => ({ auth: { currentUser: { uid: 'fake' } } }));
jest.mock('../../pages/payroll/utils/laborStatementOutput', () => ({
  summarizeSheet: () => ({ totalManDay: 1.5, totalAmount: 300000, combinedAmount: 315000 }),
}));
const request = callAgent as jest.Mock;
const grant = { enabled:true, features:['read','support','export'], positionId:'other', revision:2, runtimeRevision:1 };
const rows = [{month:'2026-11',showBillingColumns:true}] as LaborStatementDocument[];
const checks = [{days:1.5,amount:300000,total:315000}];
beforeEach(() => { request.mockReset().mockResolvedValue(grant); });
it('시트 개수와 공수, 후청구 포함 원 단위 합계가 일치해야 저장할 수 있다', async () => {
  const check = await verifyAgentWorkbook(rows, '2026-11');
  await expect(check(checks)).resolves.toBeUndefined();
  await expect(check([])).rejects.toThrow('대조');
  await expect(check([{...checks[0],total:315001}])).rejects.toThrow('대조');
  await expect(verifyAgentWorkbook(rows,'2026-12')).rejects.toThrow('조회 월');
});
it('엑셀 생성 중 직책을 변경하거나 권한을 회수하면 기기 저장을 중지한다', async () => {
  const check = await verifyAgentWorkbook(rows,'2026-11');
  request.mockResolvedValueOnce({...grant,revision:3});
  await expect(check(checks)).rejects.toThrow('권한 변경');
  request.mockResolvedValueOnce({...grant,features:['read']});
  await expect(check(checks)).rejects.toThrow('권한');
});
