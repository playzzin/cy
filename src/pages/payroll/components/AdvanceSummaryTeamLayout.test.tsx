import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import AdvanceSummaryTeamLayout from './AdvanceSummaryTeamLayout';

test('엑셀형과 넓게 보기 전환에도 팀 순서와 편집 중인 입력을 유지한다', () => {
    const cards = [
        <section key="long" aria-label="긴 팀">긴 팀<input aria-label="편집 중인 비고" defaultValue="" /></section>,
        <section key="short" aria-label="짧은 팀">짧은 팀</section>,
        <section key="next" aria-label="다음 팀">다음 팀</section>,
        <section key="fourth" aria-label="네 번째 팀">네 번째 팀</section>,
        <section key="fifth" aria-label="다섯 번째 팀">다섯 번째 팀</section>,
    ];
    const { rerender } = render(<AdvanceSummaryTeamLayout mode="compact">{cards}</AdvanceSummaryTeamLayout>);
    expect(screen.getByRole('group', { name: '팀별 가불목록' })).toHaveClass('as-team-grid-compact');
    const input = screen.getByRole('textbox', { name: '편집 중인 비고' });
    fireEvent.change(input, { target: { value: '저장 전 초안' } });
    rerender(<AdvanceSummaryTeamLayout mode="wide">{cards}</AdvanceSummaryTeamLayout>);
    expect(screen.getByRole('group', { name: '팀별 가불목록' })).toHaveClass('as-team-grid-wide');
    expect(screen.getByRole('textbox', { name: '편집 중인 비고' })).toBe(input);
    expect(input).toHaveValue('저장 전 초안');
    expect(within(screen.getByRole('group', { name: '팀별 가불목록' })).getAllByRole('region').map(card => card.textContent))
        .toEqual(['긴 팀', '짧은 팀', '다음 팀', '네 번째 팀', '다섯 번째 팀']);
    rerender(<AdvanceSummaryTeamLayout mode="compact">{cards}</AdvanceSummaryTeamLayout>);
    expect(input).toHaveValue('저장 전 초안');
    expect(screen.getByRole('region', { name: '팀별 가불목록 보기' })).toHaveAttribute('tabindex', '0');
});

test('엑셀형은 회차나 검색 결과가 줄어도 같은 열 구성을 유지하고 실제 팀만 표시한다', () => {
    const cards = ['가팀', '나팀', '다팀', '라팀'].map(name =>
        <section key={name} aria-label={name}>{name}</section>);
    const layout = (count: number) =>
        <AdvanceSummaryTeamLayout mode="compact">{cards.slice(0, count)}</AdvanceSummaryTeamLayout>;
    const { rerender } = render(layout(4));
    const grid = screen.getByRole('group', { name: '팀별 가불목록' });
    const originalStyle = grid.getAttribute('style');

    for (const count of [2, 1, 3, 4]) {
        rerender(layout(count));
        const filtered = screen.getByRole('group', { name: '팀별 가불목록' });
        expect(filtered).toHaveClass('as-team-grid-compact');
        expect(filtered.getAttribute('style')).toBe(originalStyle);
        expect(within(filtered).getAllByRole('region')).toHaveLength(count);
    }
});
