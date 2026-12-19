import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BrowserRouter, MemoryRouter, Link, Route, Routes } from 'react-router-dom';
import { installUnsavedRequestHistory, useUnsavedRequestGuard } from './useUnsavedRequestGuard';
import { useMobileSidebarHistory } from './useMobileSidebarHistory';

const removeHistoryGuard = installUnsavedRequestHistory();
afterAll(removeHistoryGuard);

function Draft() {
  useUnsavedRequestGuard(true);
  return <><input aria-label="미저장 입력" defaultValue="작성 중" /><Link to="/other">다른 메뉴</Link></>;
}
it('메뉴 이동 취소 시 입력을 보존하고 확인한 경우만 이동한다', () => {
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  render(<MemoryRouter><Routes><Route path="/" element={<Draft />} /><Route path="/other" element={<div>이동 완료</div>} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('미저장 입력'), { target: { value: '보존할 내용' } });
  fireEvent.click(screen.getByText('다른 메뉴'));
  expect(screen.getByLabelText('미저장 입력')).toHaveValue('보존할 내용');
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByText('다른 메뉴'));
  expect(screen.getByText('이동 완료')).toBeInTheDocument();
  confirm.mockRestore();
});

function MobileDraft() {
  useUnsavedRequestGuard(true);
  const menu = useMobileSidebarHistory(true);
  return <><input aria-label="작성 내용" defaultValue="초안" />
    <button onClick={() => menu.setOpen(true)}>메뉴 열기</button>
    {menu.isOpen && <><button onClick={() => menu.setOpen(false)}>메뉴 닫기</button>
      <button onClick={() => menu.navigateFromMenu('/other')}>메뉴 이동</button></>}
  </>;
}

it('비동기 저장 확인 중 중복 이동을 막고 뒤로가기 승인 전까지 기존 화면을 유지한다', async () => {
  let allow!: (result: boolean) => void;
  const ask = jest.fn(() => new Promise<boolean>(resolve => { allow = resolve; }));
  function Unsaved() {
    useUnsavedRequestGuard(true, ask);
    return <Link to="/other">메뉴 이동</Link>;
  }
  window.history.replaceState({ idx: 0, key: 'start' }, '', '/other');
  window.history.pushState({ idx: 1, key: 'draft' }, '', '/draft');
  // Simulate Chrome delivering window popstate in registration order.
  const routerEvents = jest.fn();
  window.addEventListener('popstate', routerEvents, true);
  const view = render(<BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Routes><Route path="/draft" element={<Unsaved />} /><Route path="/other" element={<p>이전 화면</p>} /></Routes>
  </BrowserRouter>);
  act(() => window.history.back());
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  expect(window.location.pathname).toBe('/draft');
  expect(routerEvents).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('메뉴 이동'));
  expect(ask).toHaveBeenCalledTimes(1);
  await act(async () => allow(false));
  expect(screen.getByText('메뉴 이동')).toBeInTheDocument();
  act(() => window.history.back());
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
  await act(async () => allow(true));
  expect(await screen.findByText('이전 화면')).toBeInTheDocument();
  expect(routerEvents).toHaveBeenCalledTimes(1);
  window.removeEventListener('popstate', routerEvents, true);
  view.unmount();
  window.history.replaceState(null, '', '/');
});

it.each([true, false])('연속 뒤로가기의 주소 복원 중 확인이 끝나도 한 번만 결정한다 (이동 %s)', async allowed => {
  let decide!: (value: boolean) => void;
  const ask = jest.fn(() => new Promise<boolean>(resolve => { decide = resolve; }));
  function DraftPage() {
    useUnsavedRequestGuard(true, ask);
    return <input aria-label="메모" defaultValue="작성 중" />;
  }
  const pop = (idx: number) => act(() => {
    window.history.replaceState({ idx }, '', idx === 1 ? '/draft' : '/activity');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { idx } }));
  });
  window.history.replaceState({ idx: 1 }, '', '/draft');
  const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
  const view = render(<BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Routes><Route path="/draft" element={<DraftPage />} /><Route path="/activity" element={<p>활동 내역</p>} /></Routes>
  </BrowserRouter>);
  try {
    const memo = screen.getByLabelText('메모');
    pop(0);
    pop(1);
    pop(0);
    await act(async () => decide(allowed));
    expect(go.mock.calls).toEqual([[1], [1]]);
    pop(1);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(go.mock.calls).toEqual(allowed ? [[1], [1], [-1]] : [[1], [1]]);
    if (allowed) pop(0);
    expect(window.location.pathname).toBe(allowed ? '/activity' : '/draft');
    expect(screen.queryByLabelText('메모')).toBe(allowed ? null : memo);
  } finally {
    view.unmount();
    go.mockRestore();
    window.history.replaceState(null, '', '/');
  }
});

it('실제 브라우저 뒤로가기를 취소하면 URL과 입력을 유지하고, 확인한 경우만 이동한다', async () => {
  window.history.replaceState({ idx: 0, key: 'previous' }, '', '/other');
  window.history.pushState({ idx: 1, key: 'draft' }, '', '/draft');
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  const view = render(<BrowserRouter><Routes><Route path="/draft" element={<MobileDraft />} /><Route path="/other" element={<p>이전 화면</p>} /></Routes></BrowserRouter>);
  fireEvent.change(screen.getByLabelText('작성 내용'), { target: { value: '보존할 입력' } });
  act(() => window.history.back());
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  expect(window.location.pathname).toBe('/draft');
  expect(screen.getByLabelText('작성 내용')).toHaveValue('보존할 입력');
  confirm.mockReturnValue(true);
  act(() => window.history.back());
  await screen.findByText('이전 화면');
  expect(window.location.pathname).toBe('/other');
  expect(confirm).toHaveBeenCalledTimes(2);
  view.unmount(); confirm.mockRestore();
  window.history.replaceState(null, '', '/');
});

it('작성 중 메뉴 열기와 닫기는 막지 않고 메뉴 이동 취소 후에도 닫을 수 있다', async () => {
  window.history.replaceState({ idx: 0, key: 'draft' }, '', '/draft');
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  const view = render(<BrowserRouter><Routes><Route path="/draft" element={<MobileDraft />} /><Route path="/other" element={<p>이전 화면</p>} /></Routes></BrowserRouter>);
  fireEvent.click(screen.getByText('메뉴 열기'));
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('메뉴 이동'));
  expect(confirm).toHaveBeenCalledTimes(1);
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(screen.getByText('메뉴 닫기'));
  await waitFor(() => expect(screen.queryByText('메뉴 닫기')).not.toBeInTheDocument());
  expect(screen.getByLabelText('작성 내용')).toHaveValue('초안');
  expect(confirm).toHaveBeenCalledTimes(1);
  view.unmount(); confirm.mockRestore();
  window.history.replaceState(null, '', '/');
});
