import { getDoc, setDoc, runTransaction } from 'firebase/firestore';
import { menuServiceV11 } from './menuServiceV11';
import type { SiteDataType } from '../types/menu';

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('../utils/devAdminSession', () => ({ isDevAdminSessionEnabled: () => false }));
jest.mock('../utils/devAdminFixtures', () => ({ DEV_MENU_STORAGE_KEY: 'test' }));
jest.mock('./permissionAuditService', () => ({ permissionAuditService: { logMenuAccessChanges: jest.fn() } }));
jest.mock('firebase/firestore', () => ({
    doc: jest.fn(), getDoc: jest.fn(), setDoc: jest.fn(), updateDoc: jest.fn(), onSnapshot: jest.fn(), runTransaction: jest.fn(),
}));

test('저장된 메뉴를 조회할 때 독립 근무내역과 출력일보 메뉴를 구성하며 서버 설정은 쓰지 않는다', async () => {
    menuServiceV11.clearCache();
    jest.clearAllMocks();
    const stored: SiteDataType = { pos_leader: { name: '팀장', icon: '', menu: [{ text: '인원관리', sub: [
        { text: '인원현황', path: '/manpower/team-worker-detail' },
        { id: 'saved-history', text: '근무내역' },
        { text: '신규 작업자 등록', path: '/manpower/team-worker-requests' },
    ] }] } };
    (getDoc as jest.Mock).mockResolvedValue({ exists: () => true, data: () => stored });
    const config = await menuServiceV11.getMenuConfig();
    expect(config?.pos_leader.menu[0].sub).toEqual([
        expect.objectContaining({ text: '작업자정보', path: '/manpower/team-worker-detail' }),
        expect.objectContaining({ id: 'saved-history', text: '작업자별 출력일보', path: '/manpower/team-worker-history' }),
        expect.objectContaining({ text: '급여명세서', path: '/manpower/team-worker-payslip' }),
        expect.objectContaining({ text: '신규작업자등록', path: '/manpower/team-worker-requests' }),
        expect.objectContaining({ text: '작업자 요약', path: '/manpower/summary' }),
        expect.objectContaining({ text: '일정확정보드', path: '/assignment/schedule-confirmation' }),
    ]);
    expect(config?.pos_leader.menu.find(item => item.text === '현장관리')?.sub).toEqual([
        expect.objectContaining({ text: '현장정보', path: '/manpower/site-responsible-detail' }),
        expect.objectContaining({ text: '출력일보', path: '/manpower/site-daily-report' }),
    ]);
    expect(stored.pos_leader.menu[0].sub).toHaveLength(3);
    expect(config?.pos_leader.menu).toContainEqual(expect.objectContaining({ path: '/support/vehicles/oil-cycle' }));
    expect(setDoc).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
});
