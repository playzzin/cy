import {Cell,check,columns,number,Report,table,text} from '../menuReports/table';
import {hash} from '../routines/storage';
import {bills} from './plan';

// Full outer join. The display name is a cross-check, never a join key.
export function teamCosts(reports:Report[]):Report{
  const team=reports.find(r=>r.key==='team');
  const sources=bills.flatMap(key=>reports.filter(r=>r.key===key));
  check(team&&sources.length&&sources.every(r=>r.scope.month===team.scope.month&&
    r.scope.team===team.scope.team&&!r.scope.site&&r.columns.at(-1)?.sum==='원')&&team.columns.at(-1)?.sum==='공수');
  const inputs=[team,...sources];
  const names=new Map<string,string>();
  const totals=inputs.map(()=>0);
  const groups=new Map<string,{name:string;values:(number|undefined)[]}>();
  inputs.forEach((r,i)=>{
    for(const row of r.rows){
      const id=text(i===0?row.id:row.teamId),name=text(row.team);
      const entry=groups.get(id)??{name,values:[]};
      check(entry.name===name&&(!names.has(name)||names.get(name)===id),
        '공수와 청구의 팀 ID·이름이 일치하지 않아 연결을 중단했습니다.');
      names.set(name,id);
      const amount=number(row.cells.at(-1));
      check(i===0?entry.values[0]===undefined:Number.isSafeInteger(amount));
      entry.values[i]=(entry.values[i]??0)+amount;
      totals[i]+=amount;
      groups.set(id,entry);
    }
    totals[i]=Math.round(totals[i]*1000)/1000;
    check(totals[i]===r.totals.at(-1),'팀별 연결표와 원본 합계가 다릅니다.');
  });
  const sum=(values:(number|undefined)[]):Cell=>{
    const known=values.slice(1).filter((v):v is number=>v!==undefined);
    return known.length?known.reduce((a,b)=>a+b,0):'—';
  };
  const rows=[...groups].sort((a,b)=>a[1].name.localeCompare(b[1].name,'ko',{numeric:true})).map(([id,{name,values}])=>({
    id,team:name,cells:[name,...inputs.map((_,i)=>values[i]??'—'),sum(values)]
  }));
  const detail=table('확정 일보와 같은 월의 청구팀 ID 기준입니다. —는 해당 자료 없음입니다. 청구 합계에는 확인된 초안과 확정 건만 포함합니다.',
    columns('팀','공수',...sources.map(r=>r.title+'(원)'),'청구 합계(원)'),rows);
  return {...team,...detail,title:'팀별 공수·청구 연결표',totals:['합계',...totals,sum(totals)],proof:hash(inputs.map(r=>r.proof))};
}
