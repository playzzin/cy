import {Criteria} from './range';
import {invalid} from '../menuReports/table';

export function normalizeRequest(s:string){
  return s.normalize('NFKC').replace(/\s+/g,'').toLowerCase()
    .replace(/저번달|지난달치|전달분|지난달분|지난달꺼|전달(?=팀별|공수|현장별)/g,'지난달')
    .replace(/팀별루|팀단위로|팀별로|각팀의|팀당|팀마다/g,'팀별')
    .replace(/현장별루|현장단위로|현장별로|각현장의|현장마다/g,'현장별')
    .replace(/(?:근로자|개인|사람|인원|직원)별/g,'작업자별')
    .replace(/출역일보/g,'출력일보')
    .replace(/몇명|몇사람|몇분이(?:근무|출역)/g,'인원')
    .replace(/맨데이|투입공량|공슈|공쑤|인일수|출력공수/g,'공수')
    .replace(/엑샐|엑쎌|액셀|엑셀파일|스프레드시트/g,'엑셀')
    .replace(/(?:둘|두개)다/g,'모두').replace(/빼구/g,'빼고').replace(/뺴/g,'빼')
    .replace(/식사비|밥값/g,'식대').replace(/보여쥬|보여조|뽑아봐|나열해/g,'보여줘');
}
export const dimensions={
  period:['week','month','default'],
  teams:['only','except','all','selected'],
  sites:['only','except','all','selected'],
  item:['meal','supplies','all'],
  output:['xlsx','pdf','both','none']
};
export function boundaries({filter:f,range:r}:Criteria,excel:boolean,pdf:boolean){
  return {
    period:r?.from?'week':f.month?'month':'default',
    teams:r?.teamPins?'selected':r?.omitTeams.length?'except':f.team||r?.teams.length?'only':'all',
    sites:r?.sitePins?'selected':r?.omitSites.length?'except':f.site||r?.sites.length?'only':'all',
    item:r?.item==='식대'?'meal':r?.item==='소모품'?'supplies':'all',
    output:excel&&pdf?'both':excel?'xlsx':pdf?'pdf':'none'
  };
}
export type Intent=ReturnType<typeof boundaries>;
export const structured={type:'object',properties:Object.fromEntries(Object.entries(dimensions).map(([key,values])=>[key,{type:'string',enum:values}])),required:Object.keys(dimensions)};
export function validateIntent(result:unknown,required:Intent){
  if(!result||typeof result!=='object'||Object.keys(result).length!==Object.keys(required).length||
    Object.entries(required).some(([k,v])=>(result as Record<string,unknown>)[k]!==v))
    invalid('해석한 범위가 요청과 다릅니다. 기간과 포함 또는 제외할 대상을 확인해 주세요.');
}
