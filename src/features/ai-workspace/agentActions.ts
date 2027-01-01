import { allowedMonthly } from './monthlySupportModel';
import type { Feature } from './AgentAccess';

type Link = { text: string; path: string };
export type ActionResult = { monthly?: boolean; title: string; description: string; links?: Link[]; items?: string[] };
type Board = { date: string; checked: number; missing: {team: string; site: string}[]; uncertain: number };

export const businessDate = (daysAgo = 0, now = Date.now()) => new Date(now + 9 * 3600000 - daysAgo * 86400000).toISOString().slice(0, 10);
export function supportMonth(value: string, today = businessDate()) {
  const date = value.match(/(20\d{2})[./년-](\d{1,2})(?:월|$|[^\d])/);
  if (date) return +date[2] >= 1 && +date[2] <= 12 ? date[1] + '-' + date[2].padStart(2, '0') : null;
  if (/(지난달|전달|저번달)/.test(value)) return new Date(Date.parse(today.slice(0, 7) + '-01') - 86400000).toISOString().slice(0, 7);
  return /이번달|이달/.test(value) ? today.slice(0, 7) : null;
}
function visibleMenus() {
  const detail: Link[] = [];
  window.dispatchEvent(new CustomEvent('cy-agent-visible-menu', { detail }));
  return detail.filter(({ path }, i) => /^\/[a-z0-9]/i.test(path) && detail.findIndex(m => m.path === path) === i);
}
const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, '');
const unavailable = { title: '현재 메뉴에서 확인되지 않습니다', description: '현재 직책과 선택한 메뉴 구성을 확인해 주세요. 비공개 메뉴와 다른 직책의 권한은 표시하지 않습니다.' };
export async function handleAgentAction(question: string, features: Feature[], manage = false, task?: string): Promise<ActionResult | null> {
  const text = normalize(question);
  if (task ? task==='A01'||task==='A02' : /메뉴|어디서|어디에|안보여|안보이/.test(text)) {
    const words = text.replace(/메뉴가|메뉴는|메뉴|어디서|어디에|안보이나요|안보여요|안보여|보여줘|찾아줘|찾기|알려줘|왜|열어줘|[?]/g, '');
    const matches = visibleMenus().filter(item => !words || normalize(item.text).includes(words) || words.includes(normalize(item.text)));
    if (!matches.length && manage && words.length >= 2 && words.length <= 80) {
      const { callAgent } = await import('./AgentAccess');
      const check = await callAgent<{ registered: boolean; visible: boolean }>({ action: 'explain', query: words });
      return {
        title: '내 직책 메뉴 설정 확인',
        description: !check.registered ? '현재 기본 직책의 직접 등록 메뉴에서 찾지 못했습니다. 연결 메뉴와 등록명을 확인하세요.' :
          check.visible ? '직접 등록돼 있습니다. 선택한 메뉴 모드와 세부 접근 권한을 확인하세요.' : '항목 또는 상위 메뉴가 숨김으로 설정돼 있습니다.',
        links: [{ text: '통합메뉴관리 열기', path: '/admin/menu-manager' }],
      };
    }
    if (!matches.length) return unavailable;
    return { title: '내 메뉴에서 찾은 업무', description: '현재 직책에서 보이는 메뉴 중 최대 12개입니다. 실제 조회는 각 화면의 권한을 따릅니다.', links: matches.slice(0, 12) };
  }
  if (!task && allowedMonthly(features) && /외부지원|내부지원|지원(?:나간|받은|간곳|온곳)/.test(text) && !/배정|청구팀|정산/.test(text)) {
    return {monthly:true,title:'월별 지원 노무내역서',description:'지원 내역을 확인합니다.'};
  }
  if (!task && /외부지원/.test(text) && /노무|엑셀|xlsx|명세서/.test(text)) {
    const download = /엑셀|xlsx|저장|다운로드/.test(text);
    if (!features.includes('support') || (download && !features.includes('export'))) throw new Error('외부지원 또는 파일 출력 권한을 먼저 확인해 주세요.');
    if (!visibleMenus().some(x => x.path.split('?')[0] === '/payroll/support-team')) return unavailable;
    const month = supportMonth(text);
    if (!month || /받은|들어온|제외|특정|팀|현장|부터|까지/.test(text)) return {
      title: '대상 월과 범위를 확인해 주세요', description: '한 달의 외부지원간곳 전체만 지원합니다. 예) 2026년 11월 외부지원간곳 노무내역서 엑셀',
    };
    return { title: month + ' · 외부지원간곳', description: '전체 현장을 기존 노무내역서 양식으로 엽니다. 지급 정보가 포함될 수 있으니 대상과 금액을 확인해 주세요.',
      links: [{ text: download ? '미리보기 후 엑셀 저장' : '노무내역서 미리보기', path: '/payroll/support-team?agentMonth=' + month + '&agentPreview=1' }] };
  }
  if (task ? task==='A04' : /일보/.test(text) && /미제출|미작성|미등록|누락/.test(text) && !/정산|청구/.test(text)) {
    const date = text.match(/20\d{2}-\d{2}-\d{2}/)?.[0] || (/어제|전일/.test(text) ? businessDate(1) : text.includes('오늘') ? businessDate() : '');
    if (!date || /부터|까지|지난달/.test(text)) return { title: '하루를 선택해 주세요', description: '오늘, 어제 또는 YYYY-MM-DD로 일보 미제출을 조회할 수 있습니다.' };
    const { callAgent } = await import('./AgentAccess');
    const report = await callAgent<Board>({ date }, 'aiMissingDaily');
    return { title: date + ' · 미제출 후보 ' + report.missing.length + '건',
      description: '확정 배정 ' + report.checked + '건과 일보의 현장·담당팀을 비교했습니다. 식별 정보가 부족해 비교에서 제외한 배정 ' + report.uncertain + '건.',
      items: report.missing.map(m => m.site + ' · ' + m.team),
      links: visibleMenus().filter(m => m.path.startsWith('/reports/daily?')).slice(0, 1) };
  }
  if (task ? task==='A31' : /사용량|토큰비용/.test(text)) {
    if (!features.includes('usage')) throw new Error('사용량 분석 권한이 없습니다.');
    const links = visibleMenus().filter(m => m.path === '/admin/gemini-usage-logs');
    const { callAgent } = await import('./AgentAccess');
    const data = await callAgent<{ count: number; since: string; success: number; errorPercent: number | null; costPerSuccess: number | null; missing: number }>({ action: 'usage' });
    return { title: '내 Gemini 사용량 · 이번 달', links,
      description: data.since + '부터 한국 시간 기준입니다. AI 업무 분석의 서버 호출만 집계합니다.',
      items: ['총 ' + data.count + '건 · 성공 ' + data.success + '건',
        '실패·차단 비율 ' + (data.errorPercent === null ? '집계 전' : data.errorPercent.toFixed(1) + '%'),
        '성공당 추정 비용 ' + (data.costPerSuccess === null ? '산정 불가' : '$' + data.costPerSuccess.toFixed(6)) +
          (data.missing ? ' · 비용 정보 부족 ' + data.missing + '건' : '')] };
  }
  return null;
}
