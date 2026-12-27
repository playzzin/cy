import { craTeamLabels } from './craTeamLabels';

it('CRA에서는 조직도처럼 회사별로 정렬한 번호만 표시하고 원본과 검색 순서에 영향을 주지 않는다', () => {
    const teams = [
        { id: 'b', name: '공사10', companyId: 'cy' }, { id: 'a', name: '공사2', companyId: 'cy' },
        { id: 'd', name: '가상', companyId: 'other' },
    ];
    const label = craTeamLabels(teams, [{ id: 'legacy', name: '옛 기록' }]);
    expect(label('b', '이전 명칭')).toBe('2팀');
    expect(label(undefined, '공사2')).toBe('1팀');
    expect(label('d')).toBe('1팀');
    expect(label('legacy')).toBe('3팀');
    expect(label('', '없는 이름')).toBe('');
    expect(teams[0].name).toBe('공사10');
});

it('팀 목록이 없어도 현장별로 임의의 실제 팀명을 노출하지 않는다', () => {
    const label = craTeamLabels([], [{ name: '서쪽 현장' }, { name: '동쪽 현장' }]);
    expect(label('', '동쪽 현장')).toBe('1팀');
    expect(label('', '서쪽 현장')).toBe('2팀');
    expect(label()).toBe('');
});
