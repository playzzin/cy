// A few ERP screens are guides or navigation hubs. Their shortcuts only scroll
// to an existing section. No row values, selectors or destinations come from AI.
type Anchor=[title:string,selector:string,caption?:string];
export const landmarks:Record<string,Anchor[]>={
  '/jeonkuk/recruitment':[
    ['공수별 일당','h2','공수별 일당 안내'],['예상 수령액 계산','h3','내 예상 수령액 계산해보기'],
    ['근무 시간표','h2','하루 근무 시간표']],
  '/jeonkuk/nationwide-partners':[
    ['현장 검색','input[placeholder="현장명, 주소, 회사/팀, 지역명 검색"]'],['현장 순위','h3','상위 현장 랭킹'],
    ['권역 현장','h3','권역 현장 상세'],['운영 정보','h3','운영 체크포인트']],
  '/jeonkuk/status-management':[
    ['이름 찾기','input[placeholder="이름으로 검색..."]'],['회사 관리','button','회사 관리'],
    ['현장 관리','button','현장 관리'],['작업자 관리','button','작업자 관리']],
  '/jeonkuk/db-structure':[['DB 구조','h1','실시간 DB 구조도'],['데이터 타입','h3','데이터 타입 범례']],
  '/jeonkuk/db-design':[
    ['회사','h3','Company (회사)'],['팀','h3','Team (팀)'],['현장','h3','Site (현장)'],
    ['작업자','h3','Worker (작업자)'],['작업 일보','h3','Daily Report (작업 일보)']],
  '/design/management':[['사업영역 설명','#business-detail'],['가상 시공 체험관','#business-tour-title']],
  '/worker/home':[
    ['내 일정','.tm-workflow-hub button span','내 일정'],['내 출역 확인','.tm-workflow-hub button span','내 출역 확인'],
    ['가불 신청','.tm-workflow-hub button span','가불 신청'],['휴무 신청','.tm-workflow-hub button span','휴무 신청']],
  '/test-settings':[
    ['사용 가이드','h3','사용 가이드 (필독)'],['회사 데이터','h2','회사 데이터'],['팀 데이터','h2','팀 데이터'],
    ['현장 데이터','h2','현장 데이터'],['작업자 데이터','h2','작업자 데이터'],['테스트 일보','h2','일보 데이터 (테스트용)']],
  '/design/settlement-architecture':[
    ['입력','h4','입력은 간편하게 (Smart Input)'],['보고','h4','보고는 투명하게 (Crystal Clear View)'],
    ['기록','h4','기록은 영구적으로 (Audit Trail)']],
  '/admin/project-structure':[
    ['파일 검색','input[placeholder="검색어 입력..."]'],['파일 구조','button','파일 구조'],
    ['메뉴 구조','button','메뉴 구조'],['DB 구조','button','DB 구조'],['라이브러리','button','라이브러리']],
};
export type MenuAnchor={label:string;target:HTMLElement};
const clean=(v?:string|null)=>v?.normalize('NFKC').replace(/\s+/g,'');
export function findAnchors(path:string,root:HTMLElement){
  const results:MenuAnchor[]=[];
  if(!Object.hasOwn(landmarks,path))return results;
  for(const [label,selector,caption] of landmarks[path]){
    const targets=Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(el=>
      (!caption||clean(el.textContent)===clean(caption))&&el.isConnected&&el.getClientRects().length>0&&
      !el.closest('[hidden],[inert],[aria-hidden=true],.ai-workspace,dialog')&&getComputedStyle(el).visibility==='visible');
    if(targets.length===1)results.push({label,target:targets[0]});
  }
  return results;
}
