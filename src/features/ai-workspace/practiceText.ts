// Normalize only the outer request and the polite sentence ending. Interior
// predicates (periods, exclusions, subjects and negation) must survive intact.
export function practiceText(input:string){
  return input.normalize('NFKC').trim().toLowerCase()
    .replace(/^(?:부탁해요|부탁드립니다)\s*[.!。]\s*/,'')
    .replace(/\s+/g,'').replace(/[.!?~。]+$/,'')
    .replace(/주시겠(?:어|나)요$|주실래요$|주세요$/,'줘')
    .replace(/저번달/g,'지난달');
}
export const revisionCue=(q:string)=>/^(?:그중|이중|그결과|거기서|이것|그것|선택한|이현장|이건|이사람|같은조건|아까|방금|다시)|만(?:보여|모아|남겨|알려|뽑아|해)|(?:하지마|하지말|말고|빼고|빼줘|제외|포함|중단|아니|승인|반영해|저장해)/.test(q);
export const prohibitedRevision=(s:string)=>/(?:하지마|하지말|말아|말고|아니라|취소해|금지|안해|안보여|빼고|빼줘|제외하고|제외해|무시해|(?:보여주지|하지|신청하지|바꾸지|열지|저장하지)(?:마|말|않아)|하지는마|중단해|보류해)/.test(s);
