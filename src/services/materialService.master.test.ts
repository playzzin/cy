import {
    addMaterial,
    buildMaterialBusinessKey,
    deleteMaterial,
    getAllMaterials,
    getUniqueMaterialsForSelection,
    updateMaterial,
} from './materialService';
import { MaterialSchema } from '../types/zod/materialSchema';
import { materialFirestoreService } from './materialFirestoreService';
import { materialLogService } from './materialLogService';
import type { Material } from '../types/materials';

jest.mock('./materialFirestoreService', () => ({
    materialFirestoreService: {
        getMaterial: jest.fn(), getAllMaterials: jest.fn(),
        saveMaterial: jest.fn(), saveMaterialsBatch: jest.fn(),
    },
}));
jest.mock('./teamScopedReadService', () => ({ usesTeamScopedReads: jest.fn(async () => false) }));
jest.mock('./storageService', () => ({ storageService: {} }));
jest.mock('./materialLogService', () => ({ materialLogService: { safeCreateLog: jest.fn() } }));

const makeMaterial = (id: string, overrides: Partial<Material> = {}): Material => ({
    id, category: '동바리', itemName: '수직재', spec: 'P17', unit: 'EA',
    unitPrice: 100, isActive: true, ...overrides,
});
let stored: Map<string, Material>;
let testTime = Date.parse('2026-10-16T00:00:00Z');
const seed = (...rows: Material[]) => rows.forEach(row => stored.set(row.id, row));
const activeRows = (rows: Material[], spec = 'P17') => rows.filter(row => row.spec === spec);

beforeEach(() => {
    jest.clearAllMocks();
    testTime += 120_000;
    jest.useFakeTimers().setSystemTime(testTime);
    stored = new Map();
    (materialFirestoreService.getMaterial as jest.Mock).mockImplementation(async id => stored.get(id) ?? null);
    (materialFirestoreService.getAllMaterials as jest.Mock).mockImplementation(async () => Array.from(stored.values()));
    (materialFirestoreService.saveMaterial as jest.Mock).mockImplementation(async (id, row) => stored.set(id, row));
    (materialFirestoreService.saveMaterialsBatch as jest.Mock).mockImplementation(async rows => {
        rows.forEach((row: Material) => stored.set(row.id, row));
    });
});
afterEach(() => {
    jest.useRealTimers();
});

it('품명 없이 규격만 등록한 자재도 저장 스키마와 선택 목록에서 유지된다', async () => {
    const id = await addMaterial({ category: '동바리', itemName: '', spec: 'QA-SPEC-ONLY', unit: '', isActive: true });
    expect(MaterialSchema.parse(stored.get(id))).toMatchObject({ itemName: '', spec: 'QA-SPEC-ONLY', unit: 'EA' });
    expect(await getUniqueMaterialsForSelection()).toEqual(expect.arrayContaining([
        expect.objectContaining({ id, itemName: '', spec: 'QA-SPEC-ONLY', unit: 'EA' }),
    ]));
});

it('기본 여부가 누락된 구형 행보다 최신 수정 행을 선택하고 빈 설명도 유지한다', async () => {
    seed(makeMaterial('legacy', { description: '이전 설명', updatedAt: new Date(1000) as any }),
        makeMaterial('edited', { isCatalogDefault: false, description: '', updatedAt: new Date(2000) as any }));
    expect(activeRows(await getUniqueMaterialsForSelection())[0]).toMatchObject({ id: 'edited', description: '' });
});

it('삭제한 자재의 일반 중복과 기본 카탈로그를 함께 숨기고 새 조회에서도 복원하지 않는다', async () => {
    const selected = makeMaterial('selected');
    const catalogId = `catalog_${encodeURIComponent(buildMaterialBusinessKey(selected))}`;
    seed(selected, makeMaterial('duplicate'), makeMaterial(catalogId, { isCatalogDefault: true }),
        makeMaterial('unrelated', { spec: 'QA-OTHER' }));

    await deleteMaterial(selected);

    expect(activeRows(await getAllMaterials())).toEqual([]);
    expect(stored.get('duplicate')?.isActive).toBe(false);
    expect(stored.get(catalogId)?.hiddenCatalogDefault).toBe(true);
    expect(stored.get('unrelated')?.isActive).toBe(true);
    expect(stored.has('selected')).toBe(true);
    expect(materialFirestoreService.saveMaterialsBatch).toHaveBeenCalledTimes(1);
});

it('수정 후 오래된 중복 행이 최신 값이나 지운 설명을 덮어쓰지 않는다', async () => {
    seed(makeMaterial('selected', { description: '이전 설명' }), makeMaterial('duplicate', { description: '다른 설명' }));
    await updateMaterial('selected', { description: '', unitPrice: 350, safetyStock: 25 });

    const rows = activeRows(await getUniqueMaterialsForSelection());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'selected', description: '', unitPrice: 350, safetyStock: 25 });
    expect(stored.get('duplicate')?.isActive).toBe(false);
});

it('규격 변경 시 이전 중복과 자동 카탈로그가 다시 나타나지 않는다', async () => {
    seed(makeMaterial('selected'), makeMaterial('duplicate'));
    await updateMaterial('selected', { spec: 'QA-RENAMED' });

    const rows = await getAllMaterials();
    expect(activeRows(rows)).toEqual([]);
    expect(activeRows(rows, 'QA-RENAMED')).toHaveLength(1);
});

it('기본 카탈로그 대신 등록한 단일 자재의 규격을 바꿔도 이전 규격이 복원되지 않는다', async () => {
    seed(makeMaterial('selected'));
    await updateMaterial('selected', { spec: 'QA-SINGLE' });
    expect(activeRows(await getAllMaterials())).toEqual([]);
});

it('이미 존재하는 다른 자재의 품명·규격으로 수정하면 쓰기 전에 거절한다', async () => {
    seed(makeMaterial('selected'), makeMaterial('other', { spec: 'P12' }));
    await expect(updateMaterial('selected', { spec: 'P12' })).rejects.toThrow('이미 등록된 자재');
    expect(materialFirestoreService.saveMaterialsBatch).not.toHaveBeenCalled();
    expect(materialFirestoreService.saveMaterial).not.toHaveBeenCalled();
});

it('묶음 저장 실패 시 성공 로그를 남기거나 저장된 원본을 바꾸지 않는다', async () => {
    seed(makeMaterial('selected'), makeMaterial('duplicate'));
    (materialFirestoreService.saveMaterialsBatch as jest.Mock).mockRejectedValueOnce(new Error('permission-denied'));
    await expect(deleteMaterial('selected')).rejects.toThrow('permission-denied');
    expect(stored.get('selected')?.isActive).toBe(true);
    expect(stored.get('duplicate')?.isActive).toBe(true);
    expect(materialLogService.safeCreateLog).not.toHaveBeenCalled();
});

it('이전 자동 기본 목록을 제외하고 엑셀의 91개를 조회하되 저장 문서를 보존한다', async () => {
    const old = makeMaterial('old-default', { isCatalogDefault: true });
    const legacy = makeMaterial('old-description', { description: 'Excel 기본 자재', spec: 'H02' });
    seed(old, legacy);
    const rows = await getUniqueMaterialsForSelection();
    expect(rows).toHaveLength(91);
    expect(rows[0]).toMatchObject({ category: '동바리', itemName: '수직재', spec: 'P-17' });
    expect(rows[40]).toMatchObject({ category: '비계', itemName: '수직재', spec: 'P-38' });
    expect(rows[81]).toMatchObject({ category: '기타', itemName: '파이프', spec: '6M' });
    expect(stored.get(old.id)).toEqual(old);
    expect(stored.get(legacy.id)).toEqual(legacy);
    expect(materialFirestoreService.saveMaterialsBatch).not.toHaveBeenCalled();
    expect(await getAllMaterials()).toHaveLength(91);
    expect(materialFirestoreService.saveMaterial).not.toHaveBeenCalled();
    expect(stored.size).toBe(2);
});

it('빈 원본에서 조회는 쓰지 않고 명시적으로 바꾼 기본 자재만 저장한다', async () => {
    const rows = await getUniqueMaterialsForSelection(true);
    expect(rows).toHaveLength(91);
    expect(stored.size).toBe(0);
    await updateMaterial(rows[0].id, { unit: 'BOX' }, rows[0]);
    expect(stored.size).toBe(1);
    expect((await getAllMaterials()).find(row => row.id === rows[0].id)?.unit).toBe('BOX');
    await deleteMaterial(rows[1].id);
    expect(stored.size).toBe(2);
    expect((await getAllMaterials()).some(row => row.id === rows[1].id)).toBe(false);
});

it('다른 창에서 바뀐 자재는 오래된 입력 양식으로 저장하지 않는다', async () => {
    const original = makeMaterial('qa-unit', { unit: 'BAG' });
    seed({ ...original, unit: 'PAIR' });
    await expect(updateMaterial(original.id, { unit: 'BOX' }, original)).rejects.toThrow('다른 창');
    expect(materialFirestoreService.saveMaterialsBatch).not.toHaveBeenCalled();
    expect(stored.get(original.id)?.unit).toBe('PAIR');
});

it('직접 등록하거나 수정한 구형 품목은 추가 자재로 보존하고 삭제한 기본 품목을 복원하지 않는다', async () => {
    seed(makeMaterial('manual'), makeMaterial('catalog_edited', { isCatalogDefault: false, spec: 'QA-EDITED' }),
        makeMaterial('catalog_list_v2_hidden', { spec: 'P-17', isActive: false, hiddenCatalogDefault: true }));
    const rows = await getUniqueMaterialsForSelection();
    expect(rows).toHaveLength(92);
    expect(rows.some(row => row.spec === 'P-17')).toBe(false);
    expect(rows.some(row => row.id === 'manual')).toBe(true);
    expect(rows.some(row => row.id === 'catalog_edited')).toBe(true);
    expect(rows.some(row => row.spec === 'P-12')).toBe(true);
});

it('이전 목록에서 이동·숨김 처리한 문서는 보존하고 새 엑셀의 모든 품목을 구성한다', async () => {
    const moved = makeMaterial(`catalog_${encodeURIComponent('동바리::발판::5018')}`, {
        category: '시스템', itemName: '발판', spec: '5018', isCatalogDefault: false,
    });
    const hidden = makeMaterial('old-hidden', { itemName: '멍에재', spec: '2.5M', isActive: false, hiddenCatalogDefault: true });
    seed(moved, hidden);
    const rows = await getUniqueMaterialsForSelection();
    expect(rows.filter(row => row.isCatalogDefault)).toHaveLength(91);
    expect(rows).toEqual(expect.arrayContaining([
        expect.objectContaining({ category: '동바리', itemName: '발판', spec: '5018' }),
        expect.objectContaining({ category: '동바리', itemName: '멍에재', spec: '2.5M' }),
        expect.objectContaining({ id: moved.id, category: '시스템' }),
    ]));
    expect(stored.get(moved.id)).toEqual(moved);
    expect(stored.get(hidden.id)).toEqual(hidden);
});

it('새 기준 품목과 동일한 직접 등록 자재를 삭제하면 새 기본 품목도 다시 생성하지 않는다', async () => {
    const manual = makeMaterial('manual-current', { spec: 'P-17' });
    seed(manual);
    await deleteMaterial(manual);
    expect((await getAllMaterials()).some(row => row.spec === 'P-17')).toBe(false);
    expect(materialFirestoreService.saveMaterialsBatch).toHaveBeenCalledTimes(1);
});
