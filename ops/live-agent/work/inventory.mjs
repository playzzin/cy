import {active,arr,dateOf,group,num,plus,round,sub,sum,table,txt} from './common.mjs';

const key=(site,material,unit)=>site&&material&&unit?JSON.stringify([site,material,unit]):'';
export function inventory(d,c,file){
  const counts=new Map(group(arr(file?.rows).filter(x=>x['실사수량']!=null),x=>key(txt(x['현장ID']),txt(x['자재ID']),txt(x['단위']))));
  const lines=[...d.inbound.filter(active).map(x=>({...x,arrival:true})),...d.outbound.filter(active)];
  let missing=0;
  const rows=group(lines,r=>key(r.siteId,r.materialId,r.unit)||'unknown'+(++missing)).map(([id,v])=>{
    const amounts=items=>items.length?sum(items.map(r=>r.quantity)):0;
    const a=amounts(v.filter(x=>x.arrival)),b=amounts(v.filter(x=>!x.arrival));
    const match=counts.get(id)||[],source=match.length===1?match[0]:null;
    const opening=num(source?.['기초수량']),actual=num(source?.['실사수량']);
    const expected=sum([opening,a,b==null?null:-b]);
    const diff=sub(actual,expected),x=v[0];
    return [x.siteName,x.itemName,x.spec||'—',x.unit,opening,a,b,expected,actual,diff,
      id.startsWith('unknown')?'식별자·단위 확인 필요':match.length>1?'복수 실사표 검토':
      diff==null?'기초·실사 미확인':diff?'수량 차이':expected<0?'음수 검토':'일치'];
  });
  return table('현장|자재|규격|단위|기초|입고|출고|예상 잔량|실사|수량 차이|검토',rows,
    '현장·자재 ID와 단위가 같은 기간 내 거래만 대조합니다. 기초 + 입고 − 출고 = 예상 잔량입니다. 조회 월의 거래가 없는 실사표 행은 포함하지 않습니다.');
}
function validDate(value){
  const day=dateOf(value);
  return day&&Number.isFinite(Date.parse(day))&&plus(day,0)===day?day:'';
}
export function late(d,c,file){
  const records=new Map(group(arr(file?.rows).filter(x=>txt(x['출고ID'])),x=>txt(x['출고ID'])));
  let missing=0;
  const rows=d.outbound.filter(active).flatMap(r=>{
    const recordsForId=records.get(r.id)||[],line=recordsForId.length===1?recordsForId[0]:null;
    const a=validDate(r.returnDueDate),b=validDate(line?.['반납기한']);
    const actual=validDate(r.returnedAt),reported=validDate(line?.['반납일']);
    const date=a||b;
    if(recordsForId.length>1||!date||a&&b&&a!==b||actual&&reported&&actual!==reported||
       r.returnedAt&&!actual||line?.['반납일']&&!reported||r.returnDueDate&&!a||line?.['반납기한']&&!b){
      missing++;return [];
    }
    if(actual||reported||date>=c.day)return [];
    return [[r.siteName,r.itemName,r.spec||'—',r.unit,num(r.quantity),date,round((Date.parse(c.day)-Date.parse(date))/86400000),a?'출고 원본':'선택한 확인표']];
  });
  return {...table('현장|품목|규격|단위|출고 수량|반납 기한|경과일|근거',rows,
    '기간 내 출고 중 '+c.day+' 기준 반납일 미기록 건입니다. 기한 미등록·불일치 '+missing+'건은 판정에서 제외했습니다.'),
    review:missing?'반납 기한·증빙 미확인 '+missing+'건':''};
}
