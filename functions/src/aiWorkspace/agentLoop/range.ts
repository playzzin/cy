import {check,dayAt,invalid,Scope} from '../menuReports/table';

export type Pin={id:string;label:string};
export type Range={byAmount?:boolean;teamPins?:Pin[];sitePins?:Pin[];teams:string[];sites:string[];omitTeams:string[];omitSites:string[];from:string;to:string;item:string};
export type Criteria={filter:Scope;range?:Range};
export const emptyRange=():Range=>({teams:[],sites:[],omitTeams:[],omitSites:[],from:'',to:'',item:''});
const excludes=/(?:은|는|을|를|만)?(?:제외(?:해줘|하고|해|한)?|빼(?:고|줘|주세요|서|면)?)/;
const connector='(?:이랑|랑|와|과|및|,|하고|그리고|또는|[+])';
const list=(token:string)=>new RegExp('(?:'+token+')(?:'+connector+'(?:'+token+'))*','g');
const unclear=():never=>invalid('원하는 범위를 명확히 알려주세요. 예를 들어 “지난주 1팀과 3팀만” 또는 “A현장 제외”로 요청할 수 있습니다.');
const unique=(a:string[])=>[...new Set(a)].sort((a,b)=>a.localeCompare(b,'ko',{numeric:true}));
export const hasRange=(r:Range)=>!!(r.byAmount||r.teamPins||r.sitePins||r.from||r.item||r.teams.length||r.sites.length||r.omitTeams.length||r.omitSites.length);
export function lastWeek(now:number){
  const date=new Date(dayAt(now)+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7)-7);
  const from=date.toISOString().slice(0,10);
  date.setUTCDate(date.getUTCDate()+6);
  return {from,to:date.toISOString().slice(0,10)};
}
export function scopeLabel({filter,range:r}:Criteria){
  return [r?.from?r.from+' ~ '+r.to:filter.month,filter.team,filter.site,
    r?.teams.join('·'),r?.sites.join('·'),r?.omitTeams.length?r.omitTeams.join('·')+' 제외':'',
    r?.omitSites.length?r.omitSites.join('·')+' 제외':'',r?.item,r?.byAmount?'큰 값부터':''].filter(Boolean).join(' / ');
}
// Parse only explicit lab selectors. Unrecognized scope words must not silently
// turn a restricted request into an unrestricted one.
export function parseRange(input:string,now:number,prior?:Criteria){
  let raw=input.normalize('NFKC').replace(/\s+/g,'').toLowerCase().replace(/지난주간|저번주|전주간/g,'지난주');
  const within=/^(?:그중|이중|그결과중|해당결과중|방금결과중|기존선택중|여기서|그중에서)/.test(raw);
  // Never guess which side of a selector the user meant to keep.
  if(/말구|외에|제회|재외|제왜|이외|외의|외만|빼구|아닌|아니고|제거|제와|제외말고|제외하지/.test(raw)||
    /(?:팀|현장)(?:은|는|을|를)?(?:말|외(?!부지원)|빼지|빼진|빼면안)/.test(raw))return unclear();
  if(within&&!prior)return invalid('먼저 기준이 될 결과를 조회해 주세요.');
  if(/(?:빼지|제외하지|포함하지|누락없이|제외하지말고)/.test(raw))return unclear();
  if(/(?:\d+|[a-z])[,·](?:\d+팀|[a-z]현장)|\d+(?:팀|번)?(?:~|-|에서|부터)\d+팀|지지난주|다다음|주간|주말|평일|금주|최근|분기|상반기|하반기|오늘자|전날|(?:어제|내일)|지난\d|[가-힣]요일|\d+일간|\d+주/.test(raw))return unclear();
  if(/(?:또는|아니면|혹은)/.test(raw))return unclear();
  const range={...emptyRange(),...prior?.range};
  const items=raw.match(/식대|식비|소모품/g);
  if(items){
    if(items.length!==1||/(?:식대|식비|소모품)(?:를|을)?(?:제외|빼)/.test(raw))return unclear();
    range.item=items[0]==='소모품'?'소모품':'식대';
    raw=raw.replace(items[0],'');
  }
  const month=/월|이번달|지난달|저번달|이달|20\d\d-\d\d/.test(raw);
  const week=raw.includes('지난주');
  if(week&&(month||(raw.match(/지난주/g)||[]).length>1))return unclear();
  if(week)Object.assign(range,lastWeek(now));
  else if(month)Object.assign(range,{from:'',to:''});
  raw=raw.replace('지난주','').replace(/(팀|현장)·(?=\d+팀|[a-c]현장)/g,'$1,');
  const local:Record<'team'|'site',string>={team:prior?.filter.team||'',site:prior?.filter.site||''};
  for(const [axis,include,omit,token,all] of [
    ['team','teams','omitTeams','\\d+팀',/전체팀|(?<!\d)팀전체/],
    ['site','sites','omitSites','[a-c]현장',/전체현장|(?<![a-c])현장전체/]
  ] as const){
    const matches=[...raw.matchAll(list(token))];
    if(matches.length>1||matches.length&&all.test(raw))return unclear();
    const pinned=axis==='team'?range.teamPins:range.sitePins;
    if(pinned&&(all.test(raw)||matches.length))return invalid('선택 행을 바꾸려면 원본 표에서 대상을 다시 선택해 주세요.');
    if(all.test(raw)){range[include]=[];range[omit]=[];local[axis]='';}
    if(!matches.length)continue;
    const hit=matches[0];
    const picks=unique((hit[0].match(new RegExp(token,'g'))||[]).map(x=>x.toUpperCase()));
    if(!picks.length||picks.length>8||axis==='team'&&picks.some(x=>!/^([1-9]\d?)팀$/.test(x)))return unclear();
    const start=hit.index!,end=start+hit[0].length;
    const suffix=raw.slice(end).match(new RegExp('^'+excludes.source))?.[0];
    const restore=raw.slice(end).match(/^(?:을|를|은|는|도)?다시포함(?:해줘|해|하고)?/)?.[0];
    const before=local[axis]?[local[axis]]:range[include];
    local[axis]='';
    if(suffix){
      if(before.length){
        if(picks.some(x=>!before.includes(x)))return unclear();
        range[include]=before.filter(x=>!picks.includes(x));
        if(!range[include].length)return invalid('제외하면 선택한 대상이 남지 않습니다. 남길 팀이나 현장을 지정해 주세요.');
      }else range[omit]=unique([...range[omit],...picks]);
    }else if(restore){
      if(!prior||within)return unclear();
      if(before.length)range[include]=unique([...before,...picks]);
      range[omit]=range[omit].filter(x=>!picks.includes(x));
    }else{
      if(prior&&picks.some(x=>range[omit].includes(x)||within&&before.length&&!before.includes(x)))
        return invalid('이전 범위 밖의 대상입니다. 기존 선택을 유지하려면 남은 대상만, 범위를 바꾸려면 “전체 팀”, “전체 현장” 또는 “2팀 다시 포함”처럼 알려주세요.');
      range[include]=picks;range[omit]=[];
    }
    if(range[include].length===1){local[axis]=range[include][0];range[include]=[];}
    raw=raw.slice(0,start)+raw.slice(end+(suffix?.length||restore?.length||0));
  }
  if(excludes.test(raw)||/을빼|말고|제외|빼|빼지|제외하지|그밖에|나머지/.test(raw))return unclear();
  return {raw:raw.replace(/^(?:이중|그결과중|해당결과중|방금결과중|기존선택중|여기서)/,'그중')||'그결과',range,local};
}
export function ensureRange(r:Range,keys:string[]){
  if((r.teamPins||r.sitePins)&&keys.some(k=>!['team','site','daily'].includes(k)))return invalid('선택한 행은 팀별·현장별 공수와 상세 일보에 연결할 수 있습니다.');
  const labor=['team','site','daily','calendar'];
  if(r.item&&keys.some(k=>k!=='card'))return invalid('식대·소모품 필터는 카드 청구에서만 지원합니다.');
  const support=['external','incoming','internalIn','internalOut'];
  const materials=['trades','inbound','outbound'];
  if(r.from&&keys.some(k=>!labor.includes(k)&&!materials.includes(k)&&!['estimate','detail','transaction'].includes(k)))
    return invalid('지난주는 일보·배정·입출고·견적·명세에서 지원합니다. 월별 원장은 한 달을 선택해 주세요.');
  if((r.teams.length||r.omitTeams.length)&&keys.some(k=>![...labor,...support,'room','vehicle','card'].includes(k)))return unclear();
  if((r.sites.length||r.omitSites.length)&&keys.some(k=>![...labor,...support,...materials].includes(k)))return unclear();
  return true;
}
export function identityGuard(labels:string[],pins?:Pin[]){
  const requested=new Set(labels.filter(Boolean));
  const seen=new Map<string,string>();
  return (label:string,id:string)=>{
    if(pins)return pins.some(x=>x.id===id&&x.label===label);
    if(requested.has(label)){
      check(!!id&&(!seen.has(label)||seen.get(label)===id),label+' 이름을 쓰는 원본이 여러 개이거나 식별할 수 없습니다. 전체 목록에서 행을 직접 선택해 주세요.');
      seen.set(label,id);
    }
    return true;
  };
}
export function accepts(r:Range|undefined,team?:string,site?:string){
  if(!r)return true;
  const ok=(x:string|undefined,yes:string[],no:string[])=>!yes.length&&!no.length||!!x&&(!yes.length||yes.includes(x))&&!no.includes(x);
  return ok(team,r.teams,r.omitTeams)&&ok(site,r.sites,r.omitSites);
}
export function checkCoverage(r:Range|undefined,teams:Set<string>,sites:Set<string>){
  if(!r)return;
  for(const [labels,seen] of [[[...r.teams,...r.omitTeams],teams],[[...r.sites,...r.omitSites],sites]] as const){
    const missing=labels.filter(x=>!seen.has(x));
    check(!missing.length,missing.join('·')+'의 원본을 찾지 못했습니다. 기간이나 대상을 다시 선택하세요.');
  }
}
