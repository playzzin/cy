// Inputs are NFKC-normalized and compacted before these checks. A headcount is
// an aggregate, while a first-person or named worker is a different population.
export function asksForWorker(q:string){
  const individuals=/(?:이|해당|선택한|지정한|그|특정)(?:근로자|작업자|사람|직원)|동명이인|특정인|(?:한|두|세|네|\d+)(?:사람|명|분의공수)|(?:개인|근로자|작업자|직원|사람)(?:의|만)|[가-힣](?:님|씨)(?:의|가|만|은|지난달|이번달|공수|출역)/;
  const self=/(?:내|(?<!어|그|실|언|문|공)제|나의|저의|본인|본인의|나만|저만)(?:가(?:직접)?)?(?:(?:지난달|저번달|이번달|전월|올해|\d{1,2}월)(?:에)?)?(?:개인)?(?:공수|출역|근무|출근|일한|작업한|투입|일보|출력일보)/;
  return individuals.test(q)||self.test(q)||/개인(?:의|만)?(?:공수|근무|출역|출력일보)/.test(q);
}

// The account lookup cannot impersonate a requested position. A named menu
// such as 작업자 등록 or 팀장 메뉴 is still searchable through the menu finder.
const positions=/팀장|반장|조장|사무직|사무실직원|사원|임원|대표이사|대표님|매니저|관리자|개발자|dev|과장|부장|대리|직원/;
export function comparesRoles(q:string,ownPositionOnly=false){
  if(ownPositionOnly&&positions.test(q.replace(/(?:작업자|직원)(?:등록|관리|정보|목록|요약)/g,'')))return true;
  const comparison=/비교|대조|차이|달라|다른|다르|다를|영향/;
  if(/다른직책|직책별|직급별|권한별|직책간|직급간/.test(q)||
    comparison.test(q)&&/직책|직급|권한|메뉴|접근/.test(q))return true;
  const roles=q.replace(/(?:작업자|근로자)(?:등록|관리|정보|목록|요약)/g,'')
    .match(/팀장|반장|매니저|관리자|사무직|사무실직원|사원|개발자|dev|대표이사|근로자|작업자/g);
  return new Set(roles||[]).size>1;
}

export function outsidePersonalMonth(q:string){
  const period=/실패|오류|유형|최근|일주일|주간|주별|주차|주마다|(?:한|두|세|네|몇|전|이번|다음|금)주|지난|저번|어제|오늘|전월|작년|올해|분기|연간|일별|월별|하루|이틀|사흘|일간|금일|당일|시간별|일일|주말|\d+(?:년|월|일|주|시간)|\d[./-]\d|부터|까지/;
  const others=/회사|법인|사업자|조직|전사|타인|다른사람|다른사용자|직원|직책|부서|팀|현장|[가-힣](?:님|씨)의|전체(?:계정|사용자)|모든(?:사용자|사람)|사용자별|계정별/;
  return period.test(q)||others.test(q)||positions.test(q)||/전체.*사용량/.test(q)&&!/내|나의|본인|저의/.test(q);
}
