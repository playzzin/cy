import { combineIdentityRegistrationReads } from './identityBundleService';

jest.mock('../config/firebase', () => ({ functions: {} }));
jest.mock('./aiSettingsService', () => ({ aiSettingsService: {} }));

const source = { name: '가상 대상', idNumber: '000000-0000000', address: '가상로 1-2' };

it('combines complementary document reads and keeps the first spelling for matching fields', () => {
  expect(combineIdentityRegistrationReads([
    { ...source, idNumber: '' },
    { ...source, name: '가상대상', address: '' },
  ])).toEqual({ ...source, addressConflict: false });
});

it('keeps an address conflict blank and distinguishes hyphenated building numbers', () => {
  expect(combineIdentityRegistrationReads([source, { ...source, address: '가상로 12' }]))
    .toEqual({ ...source, address: '', addressConflict: true });
});

it('rejects conflicting names, numbers, and a previously combined image with mixed owners', () => {
  expect(() => combineIdentityRegistrationReads([source, { ...source, name: '다른 대상' }])).toThrow('이름 또는 번호');
  expect(() => combineIdentityRegistrationReads([source, { ...source, idNumber: '000000-0000001' }])).toThrow('이름 또는 번호');
  expect(() => combineIdentityRegistrationReads([{ ...source, mixedIdentities: true }])).toThrow('서로 다른 사람');
});
