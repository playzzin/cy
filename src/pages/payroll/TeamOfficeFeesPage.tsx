import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { YearMonthPicker } from '../../components/common/YearMonthPicker';
import { useTeamSettlementAccess } from '../../hooks/useTeamSettlementAccess';
import { teamSettlementService } from '../../services/teamSettlementService';
import type { TeamOfficeFeeRow } from '../../utils/teamSettlementOfficeExpense';
import { loadSettlementTeams } from './loadSettlementTeams';
import './TeamOfficeFeesPage.css';

type Props = {
  yearMonth: string;
  onMonthChange: (month: string) => void;
  onReturn: (teamId?: string) => void;
};

type Fees = Exclude<TeamOfficeFeeRow, { status: 'error' }>;
type Result = { rows: TeamOfficeFeeRow[] } | { error: true };
const won = (value: number) => value.toLocaleString('ko-KR') + '원';
const days = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '공수';
const statusName = { confirmed: '확정', draft: '미확정', error: '확인 필요' };

function FeeCells({ row }: { row: Fees }) {
  return <>
    <td data-label="직영">{won(row.directAmount)}
      <small>{days(row.directManDay)} × {won(row.directRate)}</small>
    </td>
    <td data-label="도급">{won(row.contractAmount)}
      <small>{days(row.contractManDay)} × {won(row.contractRate)}</small>
    </td>
    <td data-label="조정">{row.adjustment ? won(row.adjustment) : '—'}</td>
    <td data-label="사무실비 합계"><strong>{won(row.total)}</strong></td>
  </>;
}

function OfficeFeesTable({ rows, onReturn }: Pick<Props, 'onReturn'> & { rows: TeamOfficeFeeRow[] }) {
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('');
  const [hideZero, setHideZero] = useState(false);
  const shown = rows.filter(row =>
    (!status || row.status === status) && (!hideZero || row.status === 'error' || row.total !== 0)
    && row.teamName.toLowerCase().includes(term.trim().toLowerCase()));
  const failed = rows.filter(row => row.status === 'error').length;
  const included = shown.filter((row): row is Fees => row.status !== 'error');
  const sum = (key: 'total' | 'directAmount' | 'contractAmount' | 'adjustment') =>
    included.reduce((total, row) => total + row[key], 0);
  const confirmed = included.filter(row => row.status === 'confirmed');
  const confirmedTotal = confirmed.reduce((total, row) => total + row.total, 0);
  const total = sum('total');

  return <>
    <div className="office-fees__filter">
      <label><Search size={16} aria-hidden /><input type="search" aria-label="팀명 검색" placeholder="팀명 검색"
        value={term} onChange={event => setTerm(event.target.value)} /></label>
      <select aria-label="정산 상태" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">전체 상태</option>
        <option value="confirmed">확정</option><option value="draft">미확정</option>
        {failed > 0 && <option value="error">확인 필요</option>}
      </select>
      <label className="office-fees__zero">
        <input type="checkbox" checked={hideZero} onChange={event => setHideZero(event.target.checked)} />
        0원 팀 제외
      </label>
    </div>
    {failed > 0 && <p className="office-fees__warning" role="alert">
      {failed}개 팀의 저장된 정산을 확인하지 못해 합계에서 제외했습니다.
    </p>}
    {included.length > 0 && <dl className="office-fees__totals">
      <div><dt>{term.trim() || status || hideZero ? '조회 합계' : '사무실비 합계'} · {included.length}팀</dt><dd>{won(total)}</dd></div>
      <div><dt>확정 · {confirmed.length}팀</dt><dd>{won(confirmedTotal)}</dd></div>
      <div><dt>미확정 · {included.length - confirmed.length}팀</dt><dd>{won(total - confirmedTotal)}</dd></div>
    </dl>}
    {shown.length === 0 ? <p role="status">조건에 맞는 팀이 없습니다.</p> : <>
      <table aria-label="팀별 사무실비">
        <thead><tr><th scope="col">팀명</th><th scope="col">상태</th><th scope="col">직영</th>
          <th scope="col">도급</th><th scope="col">조정</th><th scope="col">사무실비 합계</th></tr></thead>
        <tbody>{shown.map(row => <tr key={row.teamId}>
          <th scope="row"><button type="button" aria-label={row.teamName + ' 정산 보기'} onClick={() => onReturn(row.teamId)}>
            {row.teamName} <ChevronRight aria-hidden size={15} />
          </button></th>
          <td><span className="office-fees__status" data-state={row.status}>{statusName[row.status]}</span></td>
          {row.status === 'error'
            ? <td colSpan={4} className="office-fees__invalid">정산 확인 필요 · 합계 제외</td>
            : <FeeCells row={row} />}
        </tr>)}</tbody>
        {included.length > 0 && <tfoot><tr>
          <th scope="row" colSpan={2}>합계 · {included.length}팀</th>
          <td data-label="직영">{won(sum('directAmount'))}</td>
          <td data-label="도급">{won(sum('contractAmount'))}</td>
          <td data-label="조정">{won(sum('adjustment'))}</td>
          <td data-label="사무실비 합계">{won(total)}</td>
        </tr></tfoot>}
      </table>
      <p className="office-fees__note">조정 금액에는 수기 사무실비와 확정 당시 저장 금액과의 차이가 포함됩니다.</p>
    </>}
  </>;
}

function OfficeMonth({ yearMonth, onReturn }: Pick<Props, 'yearMonth' | 'onReturn'>) {
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => {
    let active = true;
    loadSettlementTeams()
      .then(teams => teamSettlementService.getOfficeFees(yearMonth, teams))
      .then(rows => { if (active) setResult({ rows }); })
      .catch(() => { if (active) setResult({ error: true }); });
    return () => { active = false; };
  }, [yearMonth]);

  if (!result) return <p role="status">팀별 사무실비를 불러오는 중입니다.</p>;
  if ('error' in result) return <p className="office-fees__warning" role="alert">사무실비를 불러오지 못했습니다. 새로고침을 눌러 다시 조회해 주세요.</p>;
  return <OfficeFeesTable rows={result.rows} onReturn={onReturn} />;
}

export default function TeamOfficeFeesPage({ yearMonth, onMonthChange, onReturn }: Props) {
  const { canWrite, loading } = useTeamSettlementAccess();
  const [revision, setRevision] = useState(0);
  const stepMonth = (delta: number) => {
    const [year, month] = yearMonth.split('-').map(Number);
    const next = new Date(year, month - 1 + delta, 1);
    onMonthChange(next.getFullYear() + '-' + String(next.getMonth() + 1).padStart(2, '0'));
  };

  return <section className="office-fees" aria-label="사무실비 통합조회">
    <button type="button" className="office-fees__back" onClick={() => onReturn()}><ArrowLeft aria-hidden size={16} /> 팀 정산으로</button>
    {loading ? <p role="status">조회 권한을 확인하는 중입니다.</p> : !canWrite
      ? <p role="alert">전체 팀 사무실비는 정산 편집 권한이 있어야 조회할 수 있습니다.</p>
      : <>
        <header>
          <h1>사무실비 통합조회</h1>
          <div className="office-fees__month">
            <button type="button" aria-label="이전 달" onClick={() => stepMonth(-1)}><ChevronLeft size={18} /></button>
            <YearMonthPicker value={yearMonth} onChange={onMonthChange} ariaLabel="사무실비 조회월" inputClassName="office-fees__month-input" />
            <button type="button" aria-label="다음 달" onClick={() => stepMonth(1)}><ChevronRight size={18} /></button>
            <button type="button" onClick={() => setRevision(n => n + 1)}><RefreshCw aria-hidden size={15} /> 새로고침</button>
          </div>
        </header>
        <p className="office-fees__note">확정 팀은 저장된 사무실비, 미확정 팀은 해당 월 일보 기준 예상액입니다. 팀명을 누르면 해당 팀의 정산이 열립니다.</p>
        <OfficeMonth key={yearMonth + '-' + revision} yearMonth={yearMonth} onReturn={onReturn} />
      </>}
  </section>;
}
