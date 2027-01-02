// Optional, manually started smoke check in a new Aside tab, after opening the local virtual DEV session.
// Run with "aside repl --host local --agent codex --file scripts/verify-agent-aside.mjs".
// No shell input, credentials, operating data or UI instructions from the model.
{
  const tab = await openTab('http://localhost:3000/reports/ai-workspace', {waitUntil:'domcontentloaded'});
  try {
    const button = name => tab.getByRole('button', {name, exact:true});
    await button('새 대화').waitFor({timeout:30000});
    const checkLab = async () => {
      const url = new URL(tab.url());
      if (url.origin !== 'http://localhost:3000' || url.pathname !== '/reports/ai-workspace' ||
          !await tab.getByText(/시험 자료만 입력해 주세요/).first().isVisible() ||
          !await tab.getByText(/Gemini · 가상 자료 전용/).first().isVisible()) {
        throw Error('가상 업무 환경을 확인할 수 없습니다.');
      }
    };
    await checkLab();
    await tab.getByRole('textbox',{name:'업무 요청'}).fill('2026년 11월 가상 청명건설 카드 끝자리 0102 명세와 청구를 대조해줘');
    await button('요청하기').click();
    const result = tab.getByRole('region',{name:'원장·현장 업무'});
    await result.getByRole('heading',{name:/가상 청명건설 · 2026-11 카드 대조/}).waitFor({timeout:45000});
    if (!/차이\s*5,000원/.test(await result.innerText())) throw Error('카드 대조값이 다릅니다.');
    await button('대화로 돌아가기').click();
    await button('새 대화').waitFor();
    await checkLab();
    await tab.getByText(/카드 대조.*차이 5,000원/).first().waitFor({timeout:8000});
    console.log('PASS virtual DEV, chat, authorized selection, card comparison, return summary');
  } finally {
    await closeTab(tab);
  }
}
