import React from 'react';
import { readFileSync } from 'fs';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { parseCompanyNavigation, publishCompanyNavigation, readCompanyNavigation, serializeNavigation } from '../../../services/companyNavigation';
import { toCompanySiteMenu } from '../../../constants/publicCompanyPages';
import { uploadString } from 'firebase/storage';
import CompanyNavigationEditor from './CompanyNavigationEditor';

jest.mock('../../../config/firebase', () => ({storage:{}}));
jest.mock('firebase/storage', () => ({ ref: (_:unknown, key:string) => key, uploadString:jest.fn() }));

it('배포된 메뉴는 로그인 전후 모두 시공실적, 자재소개, 대표인사말 순으로 연결한다', () => {
    const pages = parseCompanyNavigation(readFileSync('public/company/navigation-v1.csv', 'utf8'));
    const labels = ['회사소개', '시공실적', '자재소개', '대표인사말', '네트워크', '사업영역', '프로젝트'];
    expect(pages.map(page => page.label)).toEqual(labels);
    expect(toCompanySiteMenu(pages).map(item => item.text)).toEqual(labels);
});

const base = '/\n/company/organization\n/company/business\n';
const registered = '/\n/company/organization\n/company/materials\n/company/business\n';
const originalFetch = global.fetch;
const showModal = HTMLDialogElement.prototype.showModal;
beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    global.fetch = jest.fn().mockResolvedValue({ok:true, text:async()=>base});
});
afterEach(() => {
    global.fetch = originalFetch;
    HTMLDialogElement.prototype.showModal = showModal;
    jest.clearAllMocks();
});

it('통합 메뉴에서 등록하고 네트워크 다음으로 옮겨 공개 경로만 저장한다', async () => {
    render(<CompanyNavigationEditor />);
    fireEvent.click(screen.getByRole('button',{name:'회사소개 상단 메뉴'}));
    fireEvent.click(await screen.findByRole('button',{name:'자재소개 추가'}));
    fireEvent.click(screen.getByRole('button',{name:'자재소개 위로'}));
    fireEvent.click(screen.getByRole('button',{name:'상단 메뉴 등록'}));
    await waitFor(()=>expect(uploadString).toHaveBeenCalledWith('public/company/navigation-v1.csv',registered,'raw',expect.objectContaining({contentType:'text/csv'})));
    expect(await screen.findByText('상단 메뉴가 등록되었습니다.')).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'자재소개 메뉴에서 빼기'}));
    expect(screen.getByRole('button',{name:'자재소개 추가'})).toBeVisible();
    expect(toCompanySiteMenu(parseCompanyNavigation(registered)).map(p=>p.text)).toEqual(['회사소개','네트워크','자재소개','사업영역']);
});

it('중복·외부 주소·ERP 메뉴와 다른 관리자의 변경을 덮는 저장을 차단한다', async () => {
    for (const csv of ['/\n/company/projects\n/company/projects','/\nhttps://example.org','/\n/payroll/monthly-wage','/company/materials','/\n/site/management']) {
        expect(()=>parseCompanyNavigation(csv)).toThrow();
    }
    expect(serializeNavigation(await readCompanyNavigation())).toEqual(base);
    await expect(publishCompanyNavigation(parseCompanyNavigation(base),registered)).rejects.toThrow('다른 관리자');
    expect(uploadString).not.toHaveBeenCalled();
});
