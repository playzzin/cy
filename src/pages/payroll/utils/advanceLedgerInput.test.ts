import type { AdvancePayment } from '../../../services/advancePaymentService';
import type { LedgerManualInput } from '../types/payroll';
import {
  buildManualInputFromAdvanceRecord,
  isLedgerManualInputUnchanged,
  pickAdvanceRecordForPayrollRow,
  resolveInitialLedgerManualInput,
} from './advanceLedgerInput';

const advanceRecord = (overrides: Partial<AdvancePayment> = {}): AdvancePayment => ({
  workerId: 'worker-1',
  workerName: 'fixture-worker-name',
  teamId: 'team-1',
  teamName: 'fixture-team-name',
  salaryModel: '월급제',
  yearMonth: '2026-07',
  items: {},
  prevMonthCarryover: 0,
  accommodation: 580000,
  privateRoom: 0,
  gloves: 0,
  deposit: 0,
  fines: 0,
  electricity: 31760,
  gas: 37550,
  internet: 0,
  water: 0,
  totalDeduction: 0,
  ...overrides,
});

const manualInput = (laborOverrides: Partial<LedgerManualInput['labor']> = {}): LedgerManualInput => ({
  invoice: {
    carry: 0,
    carrySecond: 0,
    currentAdvance: 0,
    currentAdvanceSecond: 0,
    lodging: 580000,
    electricity: 31760,
    gas: 37550,
    water: 0,
    internet: 0,
    management: 0,
    fine: 0,
    other: 0,
  },
  labor: {
    carry: 0,
    carrySecond: 0,
    currentAdvance: 0,
    currentAdvanceSecond: 0,
    lodging: 0,
    electricity: 0,
    gas: 0,
    water: 0,
    internet: 0,
    management: 0,
    fine: 0,
    other: 0,
    ...laborOverrides,
  },
  personalMemo: '',
  assignmentType: 'labor',
  itemAssignments: {},
});

describe('가불관리 → 통합급여 입력 변환', () => {
  it('재조회 시 화면에서 정규화된 기존 금액도 원본 수정액으로 갱신할 수 있다', () => {
    const loaded = manualInput({ currentAdvance: 500000 });
    const displayed = { ...loaded, allocationMode: 'split' as const };
    expect(isLedgerManualInputUnchanged(displayed, loaded)).toBe(true);
    expect(isLedgerManualInputUnchanged(manualInput({ currentAdvance: 0 }), loaded)).toBe(false);
    expect(isLedgerManualInputUnchanged({ ...loaded, personalMemo: '수정 메모' }, loaded)).toBe(false);
    expect(isLedgerManualInputUnchanged({ ...loaded, allocationMode: 'corporate' }, loaded)).toBe(false);
    expect(isLedgerManualInputUnchanged({ ...loaded, itemAssignments: { other: 'corporate' } }, loaded)).toBe(false);
  });
  it.each([200000, 0, -50000])('중복 기록이 있어도 최근 수정액 %i원을 가져온다', (amount) => {
    const previous = advanceRecord({
      items: { laborAdvance3: 500000 },
      updatedAt: new Date('2026-09-29T01:00:00.000Z'),
    });
    const edited = advanceRecord({
      items: { laborAdvance3: amount },
      updatedAt: new Date('2026-09-30T01:00:00.000Z'),
    });

    for (const records of [[previous, edited], [edited, previous]]) {
      const selected = pickAdvanceRecordForPayrollRow(records, '2026-07', {
        preferredTeamId: 'team-1', preferredSalaryModel: '월급제',
      });
      expect(buildManualInputFromAdvanceRecord(selected)?.labor.currentAdvance).toBe(amount);
    }
  });

  it('저장 시각이 없는 중복 구형 기록보다 최근 0원 수정을 우선한다', () => {
    const previous = advanceRecord({ items: { laborAdvance3: 500000 } });
    const cleared = advanceRecord({ updatedAt: new Date('2026-09-30T01:00:00.000Z') });
    expect(pickAdvanceRecordForPayrollRow([previous, cleared], '2026-07')).toBe(cleared);
  });

  it('서로 다른 팀 ID는 이름이 같아도 연결하지 않고 ID가 없는 구형 기록만 이름으로 찾는다', () => {
    const advance = advanceRecord({ teamId: 'other-team', teamName: '같은 이름' });
    const preferred = { preferredTeamId: 'team', preferredTeamName: '같은 이름', preferredSalaryModel: '월급제' };
    expect(pickAdvanceRecordForPayrollRow([advance], '2026-07', preferred)).toBeUndefined();
    const legacy = { ...advance, teamId: '' };
    expect(pickAdvanceRecordForPayrollRow([legacy], '2026-07', preferred)).toBe(legacy);
  });

  it('다른 급여 유형의 팀 ID 기록이 같은 팀명으로 저장된 월급제 가불을 가리지 않는다', () => {
    const monthly = advanceRecord({ teamId: '', salaryModel: '월급제' });
    const daily = advanceRecord({ salaryModel: '일급제' });
    expect(pickAdvanceRecordForPayrollRow([daily, monthly], '2026-07', {
      preferredTeamId: daily.teamId, preferredTeamName: daily.teamName, preferredSalaryModel: '월급제',
    })).toBe(monthly);
  });

  it('관리비의 여러 항목이 0원으로 상계될 때 이미 반영한 maintenance를 다시 차감하지 않는다', () => {
    const manual = buildManualInputFromAdvanceRecord(advanceRecord({
      items: { maintenance: 17000, management: -17000 },
    }), { maintenance: '관리비', management: '관리비' });
    expect(manual?.labor.management).toBe(0);
  });

  it('사용자 정의 ID로 저장된 기타와 노무 당월 가불을 모두 가져온다', () => {
    const result = buildManualInputFromAdvanceRecord(
      advanceRecord({
        items: {
          customOtherDeduction: 1414100,
          laborAdvance3: 500000,
          laborAdvance4: 1000000,
        },
        itemAssignments: { customOtherDeduction: 'labor' },
      }),
      { customOtherDeduction: '기타' }
    );

    expect(result?.labor.other).toBe(1414100);
    expect(result?.labor.currentAdvance).toBe(500000);
    expect(result?.labor.currentAdvanceSecond).toBe(1000000);
    expect(result?.itemAssignments?.other).toBe('labor');
  });

  it('과태료와 음수 기타 조정액을 함께 가져와 상계할 수 있다', () => {
    const result = buildManualInputFromAdvanceRecord(
      advanceRecord({
        fines: 32000,
        items: { customOtherDeduction: -32000 },
        itemAssignments: { customOtherDeduction: 'labor' },
      }),
      { customOtherDeduction: '기타' }
    );

    expect(result?.labor.fine).toBe(32000);
    expect(result?.labor.other).toBe(-32000);
  });

  it('표준 항목의 음수 정정은 기타 합계에 반영하고 구형 중첩 항목을 중복 합산하지 않는다', () => {
    const manual = buildManualInputFromAdvanceRecord(advanceRecord({
      privateRoom: -10000, gloves: -2000, deposit: -30000, items: { other: 2000, deposit: 9000 },
    }));
    expect(manual?.labor.other).toBe(-40000);
  });

  it('팀 이동 전후 가불을 각각 당시 팀의 급여 행에 연결한다', () => {
    const formerTeamRecord = advanceRecord({
      id: 'team-old_worker-1_2026-07_monthly',
      teamId: 'team-old',
      teamName: '김진민팀',
      items: { laborAdvance3: 200000 },
    });
    const currentTeamRecord = advanceRecord({
      id: 'team-new_worker-1_2026-07_monthly',
      teamId: 'team-new',
      teamName: 'fixture-team-name',
      items: { laborAdvance3: 500000 },
    });

    expect(pickAdvanceRecordForPayrollRow(
      [formerTeamRecord, currentTeamRecord],
      '2026-07',
      { preferredTeamId: 'team-old', preferredTeamName: '김진민팀', preferredSalaryModel: '월급제' }
    )).toBe(formerTeamRecord);

    expect(pickAdvanceRecordForPayrollRow(
      [formerTeamRecord, currentTeamRecord],
      '2026-07',
      { preferredTeamId: 'team-new', preferredTeamName: 'fixture-team-name', preferredSalaryModel: '월급제' }
    )).toBe(currentTeamRecord);

    expect(pickAdvanceRecordForPayrollRow(
      [currentTeamRecord],
      '2026-07',
      { preferredTeamId: 'team-old', preferredTeamName: '김진민팀', preferredSalaryModel: '월급제' }
    )).toBeUndefined();
  });

  it('가불관리 변경이 급여 초안보다 최신이면 최신 원본을 우선한다', () => {
    const source = manualInput({ other: 1414100, currentAdvance: 500000, currentAdvanceSecond: 1000000 });
    const staleDraft = manualInput();

    expect(resolveInitialLedgerManualInput({
      advanceInput: source,
      advanceUpdatedAt: '2026-08-25T02:32:00.000Z',
      settlementInput: staleDraft,
      settlementUpdatedAt: '2026-08-25T02:00:00.000Z',
      settlementStatus: 'draft',
    })).toBe(source);
  });

  it('확정된 급여는 이후 가불관리 변경으로 덮어쓰지 않는다', () => {
    const source = manualInput({ other: 1414100 });
    const confirmed = manualInput({ other: 100000 });

    expect(resolveInitialLedgerManualInput({
      advanceInput: source,
      advanceUpdatedAt: '2026-08-25T02:32:00.000Z',
      settlementInput: confirmed,
      settlementUpdatedAt: '2026-08-25T02:00:00.000Z',
      settlementStatus: 'confirmed',
    })).toBe(confirmed);
  });

  it.each([1200000, 600000, 0])('저장 시각이 손상된 초안의 100만원 대신 수정된 %i원을 가져온다', (amount) => {
    const source = manualInput({ currentAdvance: amount });
    const staleDraft = manualInput({ currentAdvance: 1000000 });
    expect(resolveInitialLedgerManualInput({
      advanceInput: source,
      advanceUpdatedAt: '2026-11-10T01:00:00.000Z',
      settlementInput: staleDraft,
      settlementUpdatedAt: { _methodName: 'serverTimestamp' },
      settlementStatus: 'draft',
    })).toBe(source);
  });

  it.each(['corporate', 'labor', 'split'] as const)('가불을 0원으로 고쳐도 초안의 %s 분류는 보존한다', (allocationMode) => {
    const source = buildManualInputFromAdvanceRecord(advanceRecord({ items: { laborAdvance3: 0 } }));
    const saved = { ...manualInput({ currentAdvance: 500000 }), allocationMode, assignmentType: 'corporate' as const };
    for (const savedAt of [{ _methodName: 'serverTimestamp' }, '2026-10-10T00:00:00Z']) {
      const result = resolveInitialLedgerManualInput({
        advanceInput: source, advanceUpdatedAt: '2026-11-10T00:00:00Z',
        settlementInput: saved, settlementUpdatedAt: savedAt, settlementStatus: 'draft',
      });
      expect(result).toMatchObject({ allocationMode, assignmentType: saved.assignmentType, labor: { currentAdvance: 0 } });
    }
  });

  it.each(['reviewed', 'confirmed', 'paid'])('저장 시각이 손상되어도 %s 급여의 검토·확정값은 보호한다', (status) => {
    const snapshot = manualInput({ currentAdvance: 1000000 });
    expect(resolveInitialLedgerManualInput({
      advanceInput: manualInput({ currentAdvance: 1200000 }),
      advanceUpdatedAt: '2026-11-10T01:00:00.000Z',
      settlementInput: snapshot,
      settlementUpdatedAt: { _methodName: 'serverTimestamp' },
      settlementStatus: status,
    })).toBe(snapshot);
  });

  it('정상 저장 시각이 있는 최신 급여 초안의 직접 수정값은 유지한다', () => {
    const draft = manualInput({ currentAdvance: 900000 });
    expect(resolveInitialLedgerManualInput({
      advanceInput: manualInput({ currentAdvance: 1200000 }),
      advanceUpdatedAt: '2026-11-10T01:00:00.000Z',
      settlementInput: draft,
      settlementUpdatedAt: '2026-11-10T02:00:00.000Z',
      settlementStatus: 'draft',
    })).toBe(draft);
  });

  it('시간 정보가 없는 구형 초안은 새로 추가된 0원 칸만 원본으로 보완한다', () => {
    const source = manualInput({ other: 1414100, currentAdvance: 500000 });
    const legacyDraft = manualInput({ currentAdvance: 200000 });

    const result = resolveInitialLedgerManualInput({
      advanceInput: source,
      settlementInput: legacyDraft,
      settlementStatus: 'draft',
    });

    expect(result?.labor.other).toBe(1414100);
    expect(result?.labor.currentAdvance).toBe(200000);
  });

  it('시각 필드 자체가 없던 구형 초안은 저장 오류로 간주하지 않고 직접 수정값을 보존한다', () => {
    const result = resolveInitialLedgerManualInput({
      advanceInput: manualInput({ currentAdvance: 1200000 }),
      advanceUpdatedAt: '2026-11-10T01:00:00.000Z',
      settlementInput: manualInput({ currentAdvance: 900000 }),
      settlementStatus: 'draft',
    });
    expect(result?.labor.currentAdvance).toBe(900000);
  });
});
