// Inputs are NFKC-normalized and compacted before these checks. A headcount is
// an aggregate, while a first-person or named worker is a different population.
// Compare both sides of a metric. A subject can come before, between or
// after the requested measures. Leave unknown words for clarification.
// A remaining subject may be a name without an honorific or possessive particle.
function unresolvedSubject(q:string,account:boolean){
  const metric=account?/gemini|제미나이|재미니|호출|사용량|사용료|비용|토큰/:/공수|출역|출근/;
  const pos=q.search(metric);
  if(pos<0)return false;
  let prefix=q
    .replace(account?/gemini|제미나이|재미니|호출(?:횟수|건수|수)?|사용량|사용료|비용|토큰|잔여량|남은|사용내역|요청수|성공|한도|얼마나|사용했어|썼어|썼는지|얼마|횟수|건수/g:
      /공수|출역자별|출역|출근|인원수|일했는지|했는지|했어|작업자수|노무비|산출액|단가|금액|현장별|팀별|팀의|팀일보|팀상세|자세히|대조하고|맞으면|다르면|결과를|차이나는|누락된|할일|스마트메모|남겨줘|등록해줘|승인없이|저장해줘|저장|다운로드|출력해줘|받기|추출해줘|한표|메모|만들어줘|만들고|뽑아줘|내려줘|보여줘|나눠줘|분리해줘|묶어줘|내보내줘|알려줘|정리해서|정리|정산|지급전|거래처|조회해줘|원장|다시|검증|시트|자료|파일/g,'')
    .replace(/보여주세요|알려주세요|알려줄래|해줄래|확인해줘|정리해줘|조회해줘|집계해줘|계산해줘|합산해줘|합쳐줘|요청해줘|집계|알려줘|해서|해줘|확인|부탁해|부탁|어떻게|어때|얼마야|몇이야|몇인지|내역|내줘|요청|결과|보여줘|보여줄래|따로|만들어주세요/g,'')
    .replace(/(?:\d{4}[-./년])?\d{1,2}(?:[-./월]\d{1,2}일?|월)|\d{4}-\d{2}|지지난달|지난달|저번달|지난주|저번주|이번달|전월|금월|과거|이달|어제|오늘|지금|현재|최근|이번주|지난번|지난번처럼|조회기간|이번|기간|모두|전체|모든|확인된|확정된|확정|실제|총계|총합|누적|합계|합산|합친|비교|보고서|조회|요약|계산|부탁해요|부탁합니다|알려줘|보여줘|확인해줘|정리해줘|같은조건|그결과|그중|이중|중에서|여기서|기존|[.,·!?~]/g,'');
  prefix=account?prefix.replace(/현재로그인한계정|본인계정|내계정|제계정|개인계정|나의계정|저의계정|본인|나의|저의|개인|ai|api/g,''):
    prefix.replace(/작업자소속팀|현장담당팀|[a-c]현장|\d+팀|작업자별|근로자별|사람별|개인별|직원별|현장별|팀별|현장마다|팀마다|현장|일자별|날짜별|월별|주별|지역별|당시|출력일보|일보|작업량|출력|공정|실인원|인원|조회한|선택한|선택된|개행|가장|제일|최다|높은|최대|많은|원본|상세|하루|정상|각각|대조|기준|보고용|엑셀|pdf|xlsx|법인카드|카드|차량|숙소|청구액|청구|합치고|그리고|제외하고|빼고|제외|포함|다시|같이|모아서|중복없이|몇명/g,'');
  return /[가-힣a-z]{2,}/.test(prefix.replace(/^(?:이|가|내|제|와|과)(?=$|[0-9])/,'').replace(/(?:으로|로만|에서|이랑|하고|까지|부터|별로|도의|의|와|과|만|은|는|을|를|에|로|도|총|각|및|중|더|한|또|좀|다)/g,''));
}
export function asksForWorker(q:string){
  const individuals=/(?:이|해당|선택한|지정한|그|특정)(?:근로자|작업자|사람|직원)|동명이인|특정인|(?:한|두|세|네|\d+)(?:사람|명|분의공수)|(?:개인|근로자|작업자|직원|사람)(?:의|만)|[가-힣](?:님|씨)(?:의|가|만|은|지난달|이번달|공수|출역)/;
  const self=/(?:내|(?<!어|그|실|언|문|공)제|나의|저의|본인|본인의|나만|저만)(?:가(?:직접)?)?(?:(?:지난달|저번달|이번달|전월|올해|\d{1,2}월)(?:에)?)?(?:개인)?(?:공수|출역|근무|출근|일한|작업한|투입|일보|출력일보)/;
  // An unresolved possessive is never an instruction to read the full ledger.
  // A team, site, period or report can legitimately be the subject of a metric.
  const owner=q.match(/(.+?)의(?=(?:(?:지난달|저번달|이번달|전월|올해|어제|오늘|\d{1,2}월|전체|합계|총|실제|총합|개인|월별|일별|작업자별|팀별|현장별))*(?:공수|출역|출력일보|근무|출근|일보|노무비|산출액))/)?.[1];
  const unbound=!!owner&&!/(?:팀|현장|일자|월|달|연도|기간|주|오늘|어제|일|일보|내역|원장|전체|조직|회사|직원들|근로자들|작업자들|그룹|결과|자료|항목|지원|곳|별)$/.test(owner);
  return unbound||unresolvedSubject(q,false)||individuals.test(q)||self.test(q)||/개인(?:의|만)?(?:공수|근무|출역|출력일보)/.test(q);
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
  const subject=q.replace(/(?:내|나의|저의|제|본인(?:의)?|현재로그인한)(?:사용자)?계정(?:의)?/g,'');
  const foreign=/(?:계정|사용자|유저|멤버|구성원|관리자|사람)/.test(subject)||
    /의(?:(?:이번달|금월|gemini|제미나이|재미니|ai|api))*(?:호출|사용량|사용료|토큰|과금|비용)/.test(subject.replace(/(?:본인|저|나|이번달|금월|gemini|ai|api)의/g,''));
  return foreign||unresolvedSubject(q,true)||period.test(q)||others.test(q)||positions.test(q)||/전체.*사용량/.test(q)&&!/내|나의|본인|저의/.test(q);
}
