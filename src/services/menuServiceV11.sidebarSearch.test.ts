import { defaultToastSettings } from '../types/toastSettings';
import { getDoc, setDoc } from 'firebase/firestore';
import { menuServiceV11 } from './menuServiceV11';
import { SiteDataType } from '../types/menu';

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('../utils/devAdminSession', () => ({ isDevAdminSessionEnabled: () => false }));
jest.mock('../utils/devAdminFixtures', () => ({ DEV_MENU_STORAGE_KEY: 'test-menu' }));
jest.mock('./permissionAuditService', () => ({ permissionAuditService: { logMenuAccessChanges: jest.fn() } }));
jest.mock('firebase/firestore', () => ({
    doc: jest.fn(), getDoc: jest.fn(), setDoc: jest.fn(), updateDoc: jest.fn(), onSnapshot: jest.fn()
}));

it('검색 사용/미사용 값을 저장 검증 과정에서 유지하고 재조회한다', async () => {
    const config: SiteDataType = {
        admin: { name: '전체', icon: 'fa-list', menu: [], sidebarSearchEnabled: true },
        pos_leader: { name: '팀장', icon: 'fa-user', menu: [{ text: '보고', path: '/report', activeColor: '#ffaa22', backgroundColor: '#ffeecc', selectedBackgroundColor: '#113355', fontPreset: 'maru-buri' }], sidebarSearchEnabled: false, sidebarAccentColor: '#2288cc', sidebarBackgroundColor: '#224466', sidebarSelectedBackgroundColor: '#ffffdd', sidebarFontPreset: 'wanted-sans' },
        custom: { name: '기존 사이트', icon: 'fa-list', menu: [] }
    };
    (setDoc as jest.Mock).mockResolvedValue(undefined);
    config.admin.toastSettings = { ...defaultToastSettings, mobile: 'bottom-center', success: { color: '#3344ff', seconds: 7, sound: 'chime' } };
    config.pos_leader.teamFontPreset = 'pretendard';
    config.pos_dev = {
        name: 'DEV', icon: 'fa-list', menu: [{ text: '결산', path: '/summary?tab=year' }],
        devMenuLayout: {
            tabs: [{ key: 'work', label: '업무 모음' }],
            groups: [{ key: '급여·정산', tab: 'work', title: '급여 확인' }],
            order: ['/summary?tab=year'],
            styles: [{ id: 'screen:/summary?tab=year', fontPreset: 'pretendard', backgroundColor: '#103344' }],
            quickLabel: '즐겨찾기',
            quickPaths: ['/summary?tab=year'],
            screens: [{ path: '/summary?tab=year', title: '연말 집계', group: '급여·정산' }],
        },
    };
    config.pos_leader.sidebarTheme = 'two-column';
    config.pos_dev.sidebarTheme = 'overlay';
    const saved = await menuServiceV11.saveMenuConfig(config);
    const persisted = (setDoc as jest.Mock).mock.calls[0][1];
    expect(persisted.admin.sidebarSearchEnabled).toBe(true);
    expect(persisted.pos_leader.sidebarSearchEnabled).toBe(false);
    expect(persisted.custom.sidebarSearchEnabled).toBeUndefined();
    expect(saved.admin.sidebarSearchEnabled).toBe(true);
    menuServiceV11.clearCache();
    (getDoc as jest.Mock).mockResolvedValue({ exists: () => true, data: () => persisted });
    const reloaded = await menuServiceV11.getMenuConfig();
    expect(reloaded?.admin.toastSettings).toEqual(config.admin.toastSettings);
    expect(reloaded?.pos_leader.toastSettings).toBeUndefined();
    expect(reloaded?.admin.sidebarSearchEnabled).toBe(true);
    expect(reloaded?.pos_leader.sidebarSearchEnabled).toBe(false);
    expect(reloaded?.pos_leader.sidebarAccentColor).toBe('#2288cc');
    expect(reloaded?.pos_leader.sidebarBackgroundColor).toBe('#224466');
    expect(reloaded?.pos_leader.sidebarSelectedBackgroundColor).toBe('#ffffdd');
    expect(reloaded?.pos_leader.sidebarFontPreset).toBe('wanted-sans');
    expect(reloaded?.pos_leader.sidebarTheme).toBe('two-column');
    expect(reloaded?.pos_dev.sidebarTheme).toBe('overlay');
    expect(reloaded?.custom.sidebarTheme).toBeUndefined();
    expect(reloaded?.pos_leader.teamFontPreset).toBe('pretendard');
    expect(reloaded?.custom.teamFontPreset).toBeUndefined();
    expect(reloaded?.pos_dev.devMenuLayout).toEqual(config.pos_dev.devMenuLayout);
    expect(reloaded?.pos_leader.devMenuLayout).toBeUndefined();
    expect(reloaded?.pos_leader.menu.find(item => item.text === '보고')).toMatchObject({ activeColor: '#ffaa22', backgroundColor: '#ffeecc', selectedBackgroundColor: '#113355', fontPreset: 'maru-buri' });
    expect(reloaded?.custom.sidebarAccentColor).toBeUndefined();
    expect(reloaded?.custom.sidebarFontPreset).toBeUndefined();
});
