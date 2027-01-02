import {chatValues,autoCompare} from './operationChat';

const company=[{id:'a',label:'가상 건설'},{id:'b',label:'가상 본사'}];
const card=[{id:'x',group:'a',label:'카드 1 · •••• 0102'},{id:'y',group:'b',label:'카드 2 · •••• 0102'}];
const scope={company,card};
const command='가상 건설 2026년 11월 카드 끝자리 0102 명세와 청구 대조';
test('카드 명세는 동일한 끝자리라도 회사 범위를 먼저 확인한다',()=>{
  expect(chatValues('cardCheck',command,scope)).toEqual({company:'a',card:'x',month:'2026-11'});
  for(const input of ['카드 끝자리 0102',command+' 가상 본사',command+' 또는 7777'])
    expect(chatValues('cardCheck',input,scope).card).toBe('');
  expect(chatValues('cardCheck',command,{company,card:[...card,{...card[0],id:'z'}]}).card).toBe('');
  expect(chatValues('cardCheck',command+' 2026년 12월',scope).month).toBe('');
  expect(chatValues('cardCheck','이번달 카드 확인',scope)).toEqual({company:'',month:'',card:''});
});
test('유일한 견적서와 저장된 버전만 선택한다',()=>{
  const estimate=[{id:'e',label:'송림 설치 견적 · LAB-03 · e'}];
  const opts={estimate,base:[{id:'v1',label:'v1'}],snapshot:[{id:'current',label:'현재 저장본'}]};
  const q='송림 설치 견적 v1과 현재 저장본을 비교해줘';
  expect(chatValues('estimateDiff',q,opts)).toEqual({estimate:'e',base:'v1',snapshot:'current'});
  expect(chatValues('estimateDiff',q+' v2',opts).base).toBe('');
  expect(chatValues('estimateDiff',q,{...opts,estimate:[...estimate,{...estimate[0],id:'f'}]}).estimate).toBe('');
  expect(autoCompare('estimateDiff',q)).toBe(true);
  expect(autoCompare('cardCheck',command+' 하지마')).toBe(false);
  expect(autoCompare('material','입고 내역 확인 후 비교')).toBe(false);
});
test('자재 입력에는 예시를 섞지 않고 없는 값과 모호한 값은 비운다',()=>{
  const prev={tradeId:'erp-test'};
  const read=(q:string)=>chatValues('material',q,{site:[{id:'test',label:'송림현장'}]},prev);
  expect(read('2026년 11월 30일 송림현장 입고 수량 5개 단가 1,200원')).toEqual({
    tradeId:prev.tradeId,direction:'inbound',site:'test',date:'2026-11-30',quantity:'5',price:'1200',product:''});
  for(const item of ['2026-02-30','2026년 11월 1팀','2026-10-01 ~ 2026-10-02'])
    expect(read(item).date).toBe('');
  expect(read('입고 출고 수량 1개 수량 2개')).toMatchObject({direction:'',quantity:'',price:''});
  expect(read('출고 단가 500원').price).toBe('');
});
test('겹치는 자재명은 규격을 함께 명시한 경우에만 구별한다',()=>{
  const product=[{id:'a',label:'가상 수평재 · 1,200 mm · 개'},{id:'b',label:'수평재 · 1800 mm · EA'}];
  const get=(q:string)=>chatValues('material',q,{product},{tradeId:'erp-test'}).product;
  expect(get('가상 수평재 입고')).toBe('');
  expect(get('가상 수평재 1200 mm 입고')).toBe('a');
  expect(get('가상 수평재 1200 mm와 수평재 1800 mm 입고')).toBe('');
});
