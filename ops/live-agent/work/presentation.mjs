import {sum} from './common.mjs';
import {reportChecks,checkText,mixedQuantities,quantityColumn} from './quality.mjs';

// Chart only a real column. An incomplete column never gets a partial total.
// Outside the allowed additive columns we show the range, never a sum of rates.
export function highlights(report){
  const {columns,rows}=report;
  const quality=checkText(reportChecks(report));
  const mixed=mixedQuantities(report);
  const summary=columns.map((name,i)=>{
    if(mixed&&quantityColumn(name))return;
    const values=rows.map(row=>row[i]).filter(Number.isFinite);
    if(!values.length||/순번|ID|행번호|^행$|일자|날짜|연도|개정|버전|시작월/.test(name))return;
    const additive=/^(?:매출|매입|공제|가산|정산 순액|일보 노무비|노무액 근거|공수|일보 공수|급여 공수|출역 행|청구액|공제 합계|청구 경비|급여|숙소|차량|기타 공제|입고|출고|인원|요청 수|토큰)(?:\(원\))?$/.test(name);
    const gap=rows.length-values.length;
    const total=additive&&!gap&&!report.separateCounts?sum(values):null;
    return {name,i,n:values.length,gap,total,min:Math.min(...values),max:Math.max(...values)};
  }).filter(Boolean);
  const headline=summary.find(x=>x.name==='수익률(%)')||summary.find(x=>/노무비|정산 순액|차액|금액|공수|청구액|매출/.test(x.name))||summary[0];
  const previous=headline?.name==='수익률(%)'?columns.indexOf('전월(%)'):-1;
  const chart=headline?rows.flatMap((row,i)=>Number.isFinite(row[headline.i])?[{
    label:(i+1)+' · '+(typeof row[0]==='string'?row[0].slice(0,25):'결과 '+(i+1)),
    value:row[headline.i],index:i,...(previous>=0&&Number.isFinite(row[previous])?{prior:row[previous]}:{})
  }]:[]).slice(0,5):[];
  const scale=Math.max(1,...chart.map(x=>Math.max(Math.abs(x.value),Math.abs(x.prior||0))));
  return {quality,summary,headline,chart,scale,compare:previous>=0};
}
export const valueText=n=>n==null?'—':n.toLocaleString('ko-KR',{maximumFractionDigits:4});
export const audiences={standard:'기본',executive:'대표 보고용',team:'팀장용',site:'현장용'};
export function present(r,audience){
  if(!Object.hasOwn(audiences,audience)||audience==='standard')return r;
  const {summary,quality}=highlights(r);
  const brief=summary.filter(m=>m.total!=null).slice(0,3).map(m=>m.name+' '+valueText(m.total)).join(' · ');
  const focus=audience==='executive'?'핵심 요약  '+(brief||quality):
    audience==='team'?'팀 검토  '+quality+' · 대상과 마감 여부를 확인하세요.':'현장 확인  '+r.from+' – '+r.to+' · 일자와 현장별 원본을 대조하세요.';
  return {...r,title:audiences[audience]+' · '+r.title,note:focus+'  /  '+(r.note||''),audience,
    sections:r.sections?.map(s=>present(s,audience))};
}
export function addOverview(book,report,logo,safe){
  const {quality,summary,headline,chart,compare,scale}=highlights(report);
  const ws=book.addWorksheet('보고 요약',{pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:1},
    views:[{showGridLines:false}]});
  ws.columns=[32,16,15,20,20,20].map(width=>({width}));
  const band=(i,words,color='FFECF3F6',ink='FF16314B',height=30)=>{
    const line=ws.getRow(i);line.height=height;
    const values=Array.isArray(words)?words:[words];
    if(values.length===1)ws.mergeCells(i,1,i,6);
    values.forEach((word,k)=>{
      const cell=line.getCell(k+1);
      cell.value=safe(word);
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:color}};
      cell.alignment={vertical:'middle',horizontal:typeof word==='number'?'right':'left',indent:1,wrapText:true};
      cell.font={name:'맑은 고딕',bold:i===2||ink==='FFFFFFFF'||k===0,size:i===2?17:10,color:{argb:ink}};
      if(typeof word==='number')cell.numFmt='#,##0.####';
    });
  };
  ws.getRow(1).height=51;
  if(logo){
    const id=book.addImage({base64:logo,extension:'png'});
    ws.addImage(id,{tl:{col:0.08,row:0.1},ext:{width:284,height:50}});
  }else band(1,'청연이엔지  /  ERP');
  band(2,report.title,'FF102B46','FFFFFFFF',42);
  band(3,report.from+' – '+report.to+'     /     '+(report.draft?'검토 초안 · 미반영':'조회용')+'     /     상세 '+report.rows.length+'행');
  band(4,quality,'FFE1F4F0','FF0D655F');
  band(5,'조회 자료   '+report.sources.join(' · ')+(report.readAt?'  /  '+report.readAt:''),'FFF1F5F9','FF405974',40);
  const note=report.note||'조회 시점 기준';
  band(6,note,'FFF1F5F9','FF405974',Math.min(320,Math.ceil(note.length/49)*20+22));
  let y=8;
  if(headline){
    band(y++,'표 순서 앞 '+chart.length+'개 수치    /    '+headline.name+'    ·    막대는 절댓값 기준','FF106D6A','FFFFFFFF');
    const maximum=Math.max(1,...chart.map(x=>Math.abs(x.value)));
    for(const {label,value} of chart){
      band(y,[label,value,'','','',''],'FFF0F6F8');
      ws.mergeCells(y,3,y,6);
      const bar=ws.getCell('C'+y);
      bar.value='▰'.repeat(Math.round(32*Math.abs(value)/maximum));
      bar.font={size:10,name:'맑은 고딕',color:{argb:value<0?'FFBF4D39':'FF0C8481'}};
      y++;
    }
    if(compare){
      band(++y,'전월 → 기준 월  /  수익률(%) · 막대는 절댓값 기준','FF106D6A','FFFFFFFF');
      for(const {label,prior,value} of chart){
        const bar=n=>Number.isFinite(n)?'▰'.repeat(Math.round(8*Math.abs(n)/scale)):'미확인';
        band(++y,[label,prior??'—',bar(prior),'→',value,bar(value)],'FFF0F6F8');
      }
      ++y;
    }
    ++y;band(y++,['항목','숫자 행','미확인','합계','최소','최대'],'FF102B46','FFFFFFFF');
    for(const m of summary){
      band(y,[m.name,m.n,m.gap,m.total??'—',m.min,m.max],y%2?'FFF1F6FA':'FFFFFFFF');
      if(Number.isFinite(m.total)){
        const col=book.getWorksheet('청연 분석').getColumn(m.i+1).letter;
        ws.getCell('D'+y).value={formula:"SUM('청연 분석'!"+col+"6:"+col+(report.rows.length+5)+")",result:m.total};
      }
      y++;
    }
    band(y++,'미확인 값이 있거나 더할 수 없는 항목의 합계는 표시하지 않습니다.','FFECF3F6');
  }
  band(y,'원본 행은 청연 분석 시트에서 확인하세요.','FFE1F4F0','FF0D655F');
}
