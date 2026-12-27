import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { findSiteAerial, siteAerials } from './siteAerials';
import SiteProjectImage from './SiteProjectImage';

const site = { name: '여의도 시공팀', address: '여의도동 25-11번지' };

it('건물 주소와 지역이 확인된 약칭만 연결하고 인접한 필지는 대체하지 않는다', () => {
    for (const building of siteAerials) {
        expect(findSiteAerial({ name: '현장', address: building.address })).toBe(building);
        expect(findSiteAerial({ name: building.area + ' 현장', address: building.shortAddress })).toBe(building);
    }
    expect(findSiteAerial(site)?.title).toBe('아크로 여의도 더원');
    expect(findSiteAerial({ ...site, name: '다른 지역' })).toBeUndefined();
    for (const address of ['여의도동 25-110', '여의도동 25-1', '여의도동 25-11 앞', '여의도동', '', undefined]) {
        expect(findSiteAerial({ ...site, address })).toBeUndefined();
    }
});

it('공용 조감도 캐시가 있어도 확인되지 않은 건물에는 다른 현장의 이미지를 쓰지 않는다', () => {
    localStorage.setItem('site-management-birdseye-urls-v1', '["other.webp"]');
    const view = render(<SiteProjectImage site={{ ...site, address: '' }} priority />);
    expect(screen.getByText('주소 미등록')).toBeVisible();
    expect(screen.queryByRole('img')).toBeNull();
    view.rerender(<SiteProjectImage site={{ ...site, address: '다른 주소', photos: ['/own.jpg'] }} priority />);
    expect(screen.getByRole('img')).toHaveAttribute('src', '/own.jpg');
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('조감도 미등록')).toBeVisible();
    localStorage.removeItem('site-management-birdseye-urls-v1');
});

it('조감도 확대·닫기는 상세 화면을 열지 않고 이미지 오류가 나면 등록 사진을 보존한다', () => {
    const open = jest.fn();
    const { showModal, close } = HTMLDialogElement.prototype;
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    try {
        render(<div onClick={open}><SiteProjectImage site={{ ...site, imageUrl: '/original.jpg' }} aerial={findSiteAerial(site)} priority /></div>);
        fireEvent.click(screen.getByRole('button', { name: /AI 조감도 크게 보기/ }));
        expect(screen.getByRole('dialog')).toHaveTextContent('실제 모습과 다를 수 있습니다');
        expect(screen.getByText('참고 자료 보기 ↗')).toHaveAttribute('href', findSiteAerial(site)?.reference);
        fireEvent.click(screen.getByRole('button', { name: '조감도 닫기' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(open).not.toHaveBeenCalled();
        fireEvent.error(screen.getByRole('img'));
        expect(screen.getByRole('img')).toHaveAttribute('src', '/original.jpg');
        expect(screen.queryByText('AI 조감도')).toBeNull();
    } finally {
        Object.assign(HTMLDialogElement.prototype, { showModal, close });
    }
});
