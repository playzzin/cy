import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { aerialStatus, findSiteAerial, siteAerials } from './siteAerials';
import SiteProjectImage from './SiteProjectImage';
import { getDoc } from 'firebase/firestore';
import { loadAerial } from './generatedSiteAerial';

jest.mock('../../config/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDoc: jest.fn() }));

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

const reference = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/verified==';
const newSite = { id: 'site-1', name: '현장 시공', address: '경기도 수원시 영통구 매영로39번길 23' };
const job = { name: newSite.name, address: newSite.address, reference, title: '청사', status: 'ready' as const,
    resolvedAddress: newSite.address, eventId: 'job-1' };
const ready = { ...newSite, geminiAerial: job };
const generated = { eventId: job.eventId, webp: { toBase64: () => 'YWJj' }, imageSources: [reference] };

it('생성 당시의 현장명, 주소, 출처가 유효하고 사용자 사진이 없을 때만 표시한다', () => {
    expect(findSiteAerial(ready)?.eventId).toBe(job.eventId);
    for (const change of [
        { address: '다른 지번' }, { name: '다른 건물' }, { photos: ['/photo.jpg'] }, { imageUrl: '/image.jpg' },
        { geminiAerial: { ...job, reference: 'https://example.org/unsupported' } },
    ]) expect(findSiteAerial({ ...ready, ...change })).toBeUndefined();
    const processing = { ...job, status: 'processing' as const, startedAt: Date.now() };
    expect(aerialStatus({ ...newSite, geminiAerial: processing })).toBe('건물 자료 확인 중');
    expect(aerialStatus({ ...newSite, geminiAerial: { ...processing, startedAt: 1 } })).toBe('조감도 생성 지연');
    expect(aerialStatus({ ...newSite, geminiAerial: { ...job, status: 'unverified' } })).toBe('건물 자료 미확인');
});

it('저장 파일의 작업 번호와 사진 출처를 확인하고 안전한 검색 제안만 노출한다', async () => {
    const aerial = findSiteAerial(ready)!;
    const read = getDoc as jest.Mock;
    for (const patch of [{ eventId: 'old' }, { imageSources: ['data:text/html,unsupported'] }, { imageSources: [] }]) {
        read.mockResolvedValueOnce({ data: () => ({ ...generated, ...patch }) });
        await expect(loadAerial(newSite.id, aerial)).rejects.toThrow();
    }
    const searchSuggestions = ['<div><a href="https://www.google.com/search?q=public">검색</a></div>',
        '<a href="https://example.org/">외부</a><script>alert(0)</script>'];
    read.mockResolvedValueOnce({ data: () => ({ ...generated, searchSuggestions }) });
    const file = await loadAerial(newSite.id, aerial);
    expect(file.searchSuggestions).toHaveLength(1);
    expect(file.searchSuggestions?.[0]).toContain('noopener noreferrer');
    read.mockResolvedValueOnce({ data: () => generated });
    render(<SiteProjectImage site={ready} aerial={aerial} priority />);
    expect(await screen.findByRole('img', { name: '청사 AI 조감도' })).toHaveAttribute('src', 'data:image/webp;base64,YWJj');
});

it('회사소개에서는 사진이 없을 때만 명시된 기본 이미지로 대체한다', () => {
    const view = render(<SiteProjectImage site={site} priority companyView />);
    expect(screen.getByText('기본 대체 이미지')).toBeVisible();
    expect(screen.getByRole('img')).toHaveAttribute('src','/company-materials/1-0.webp');
    view.rerender(<SiteProjectImage site={{ ...site, photos:['/own.jpg'] }} priority companyView />);
    expect(screen.queryByText('기본 대체 이미지')).toBeNull();
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('기본 대체 이미지')).toBeVisible();
});
