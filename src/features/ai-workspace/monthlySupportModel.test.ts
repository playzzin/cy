import {allowedMonthly,blank,defaults,Desk,interpret,monthlyIntent,prior} from './monthlySupportModel';
jest.mock('./operations',()=>({isLab:true}));
const d:Desk={company:'가상',months:['2026-11','2026-12','2027-01'],revision:'r',anchor:'2027-01',canBank:true,
  canExport:true,canVoice:true,teams:[{id:'t1',name:'1팀'},{id:'t2',name:'2팀'}],sites:[{id:'s1',name:'A현장'},{id:'s2',name:'B현장'}]};
const variants=[['전달','2026-12'],['지난 달','2026-12'],['2026년 11월','2026-11'],['이번 달','2027-01'],['1월','2027-01']];
const ways=[['지원 나간 곳','external'],['외부지원 온 곳','incoming'],['내부 지원 간 곳','internalOut'],['내부지원 받은 곳','internalIn']];
const scopes=[['1팀만','t1',''],['2팀만','t2',''],['전체 팀','all',''],['A현장만','all','s1'],['B현장만','all','s2']];
const cases=variants.flatMap(([date,month])=>ways.flatMap(([way,direction])=>scopes.map(([part,team,site])=>
  [date+' '+way+' '+part+' 보여줘',month,direction,team,site])));
test.each(cases)('%s',(request,month,direction,team,site)=>{
  expect(monthlyIntent(request)).toBe(true);
  expect(interpret(request,d)).toEqual({problem:'',excel:false,filters:{month,direction,team,sites:site?[site]:[],accounts:false}});
});
test('화면 안에서만 후속 지시를 이어가고 계좌 포함은 다시 확인한다',()=>{
  const first=interpret('전달 외부지원 간 노무 엑셀로 저장해줘',d);
  expect(first).toEqual({filters:defaults(d),problem:'',excel:true});
  const narrowed=interpret('그중 1팀만',d,{...first.filters,accounts:true,sites:['s1']});
  expect(narrowed.filters).toEqual({...defaults(d),team:'t1',sites:['s1']});
  const internal=interpret('내부 지원 나간 곳으로',d,narrowed.filters);
  const changed=interpret('이번 달로',d,internal.filters);
  expect(interpret('온 곳만',d,changed.filters).filters).toEqual({...narrowed.filters,direction:'internalIn',month:'2027-01'});
  expect(interpret('지원 받은 곳으로 변경해 줘',d,changed.filters).filters.direction).toBe('internalIn');
  expect(interpret('전달에 외부지원간 노무내역서를 엑셀로 저장해줘',d)).toEqual(first);
  expect(interpret('지난달 지원 갔던 곳 중 1팀만',d).filters).toEqual({...defaults(d),team:'t1'});
  expect(interpret('지난달 에이현장만',d,first.filters).filters.sites).toEqual(['s1']);
  expect(interpret('지난달 지원 내역 보여줘',d).problem).toMatch(/방향/);
  expect(monthlyIntent('지난달 지원 내역 보여줘')).toBe(true);
  expect(interpret('그중 1팀만',d).problem).toMatch(/이전/);
  expect(prior('2027-01')).toBe('2026-12');
});
test('모호한 지시와 금지 동작은 범위를 넓히거나 파일을 생성하지 않는다',()=>{
  const f={...defaults(d),team:'t2',sites:['s1']};
  for(const q of ['1팀과 2팀','지난달부터 전체 팀','1월까지 보여줘','2팀 말고','이 팀만','전체','금액만 송금','주민번호 포함','4월','12월과 1월','2025년 12월',
    '전체 현장 중 A현장','A현장 빼고','외부지원 간 곳과 받은 곳','내부 외부 지원','없는팀','제삼팀','3팀만','그중 12팀만','계좌 포함해서 엑셀']){
    const r=interpret(q,d,f);
    expect([q,r.problem]).toEqual([q,expect.stringMatching(/.+/)]);
    expect(r.filters).toEqual(f);
  }
  expect(interpret('지난달 외부지원 노무내역서',d).filters).toEqual({...blank(),month:'2026-12'});
  expect(interpret('이번달 외부지원간곳 1팀만',d).problem).toBe('');
  expect(allowedMonthly(['read','support'])).toBe(false);
  expect(allowedMonthly(['read','monthlySupport','support'])).toBe(true);
  expect(monthlyIntent('지원팀 배정')).toBe(false);
});
