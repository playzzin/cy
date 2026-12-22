import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { defaultToastSettings } from '../../../../types/toastSettings';
import MenuManagerHeader from './MenuManagerHeader';

it('모든 직책 공통 설정은 미리보기·취소와 적용을 구분하고 메뉴와 권한을 보존한다', () => {
    const menuData = {
        admin: { name: '전체', icon: 'fa-home', menu: [{ text: '홈', roles: ['admin'] }] },
        pos_leader: { name: '팀장', icon: 'fa-users', menu: [] }
    };
    const save = jest.fn();
    render(<MenuManagerHeader menuData={menuData} selectedSite="pos_leader" onUpdateMenuData={save}
        onSelectSite={jest.fn()} onOpenRoleManager={jest.fn()} onOpenSiteManager={jest.fn()} />);
    const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByText('토스트 설정'));
    change('모바일 위치', 'bottom-center');
    fireEvent.click(screen.getByLabelText('변경·안내 미리보기'));
    expect(screen.getByRole('region', { name: '작업 알림' })).toHaveAttribute('data-mobile', 'bottom-center');
    fireEvent.click(screen.getByText('취소'));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('토스트 설정'));
    expect(screen.getByLabelText('모바일 위치')).toHaveValue('top-center');
    change('저장·등록 효과음', 'ding');
    fireEvent.click(screen.getByText('기본값 복원'));
    expect(screen.getByLabelText('저장·등록 효과음')).toHaveValue('none');
    change('PC 위치', 'top-left');
    change('모바일 위치', 'bottom-center');
    change('저장·등록 효과음', 'chime');
    change('저장·등록 색상', '#112244');
    change('저장·등록 표시 시간', '7');
    fireEvent.click(screen.getByText('설정 적용'));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ ...menuData, admin: { ...menuData.admin, toastSettings: {
        ...defaultToastSettings, desktop: 'top-left', mobile: 'bottom-center',
        success: { color: '#112244', seconds: 7, sound: 'chime' }
    } } });
});
