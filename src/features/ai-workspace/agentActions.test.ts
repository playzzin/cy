import { businessDate, handleAgentAction, supportMonth } from './agentActions';

it('한국 날짜로 일보 전날과 1월의 전달을 계산한다', () => {
  expect(businessDate(1, Date.parse('2026-12-31T15:00:00Z'))).toBe('2026-12-31');
  expect(supportMonth('전달', '2027-01-09')).toBe('2026-12');
  expect(supportMonth('2026년11월')).toBe('2026-11');
  expect(supportMonth('2026-13')).toBeNull();
});

it('일반 분석은 Gemini 분석기로 보내고, 외부지원은 허용 메뉴 및 출력 범위를 지킨다', async () => {
  expect(await handleAgentAction('지난달 현장별 공수와 일보 금액', ['read'])).toBeNull();
  const request = '2026년 11월 외부지원간곳 노무내역서 엑셀';
  await expect(handleAgentAction(request,['read','support'])).rejects.toThrow('권한');
  const result = await handleAgentAction(request,['read','support','export']);
  expect(result?.links).toBeUndefined();
  const add = (event: Event) => (event as CustomEvent).detail.push({ text:'외부지원간곳',path:'/payroll/support-team' });
  window.addEventListener('cy-agent-visible-menu', add);
  try {
    expect((await handleAgentAction(request,['read','support','export']))?.links?.[0].path)
      .toBe('/payroll/support-team?agentMonth=2026-11&agentPreview=1');
    expect((await handleAgentAction('외부지원 메뉴 찾아줘',['read']))?.links).toHaveLength(1);
    expect((await handleAgentAction('지난달 A현장 외부지원 노무내역서',['read','support']))?.links).toBeUndefined();
  } finally { window.removeEventListener('cy-agent-visible-menu', add); }
});
