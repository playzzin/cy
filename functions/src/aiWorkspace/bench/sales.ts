import {build,Data,entry,group,ids,number,pick,plus,sum,table,Tasks} from './model';
const seed=(day:string):Data=>{
  const month=day.slice(0,7);
  return {
    sites:['a','b','c'].map(id=>({id,name:id.toUpperCase()+'현장'})),
    material:[{id:'P1',name:'발판'},{id:'P2',name:'수평재'}],
    movements:[{id:'m1',site:'a',item:'P1',in:20,out:4},{id:'m2',site:'b',item:'P1',in:10,out:0},
      {id:'m3',site:'a',item:'P2',in:10,out:8}],
    loans:[{id:'l1',site:'a',item:'P1',qty:6,due:plus(day,-1)},{id:'l2',site:'b',item:'P1',qty:3,due:plus(day,1)},
      {id:'l3',site:'a',item:'P2',qty:2,due:plus(day,-1)}],
    returns:[{id:'r1',loan:'l1',qty:2},{id:'r2',loan:'l3',qty:2}],
    slips:['a','a','b','c'].map((site,i)=>({id:'O'+i,site,name:'출고 '+i+' · '+site.toUpperCase()+'현장',qty:i+1})),
    vendors:[{id:'V1',name:'모의 공급사'}],
    estimates:['a','b'].map((site,i)=>({id:'E'+i,site,vendor:'모의 공급사',name:site.toUpperCase()+'현장 · E'+i,date:day})),
    lines:[{id:'i1',name:'발판',doc:'E0',qty:2,price:13000},{id:'i2',name:'수평재',doc:'E0',qty:5,price:1800},
      {id:'i3',name:'수직재',doc:'E1',qty:2,price:2300}],
    trades:[{id:'T1',site:'a',name:'발판',qty:2,price:13000,vendor:'모의 공급사',date:day},
      {id:'T2',site:'b',name:'수직재',qty:2,price:2300,vendor:'모의 공급사',date:day}],
    progress:[{id:'H1',site:'a',month,contract:'k1',amount:110000},{id:'H2',site:'b',month,contract:'k2',amount:90000}],
    issued:[{id:'B1',site:'a',month,contract:'k1',amount:30000},{id:'B2',site:'a',month,contract:'k1',amount:50000},
      {id:'B3',site:'b',month,contract:'k2',amount:90000},{id:'B4',site:'a',month,contract:'other',amount:20000}],
    sales:[{id:'X1',name:'거래처 A · X1',company:'p1',date:plus(day,-5),amount:30000,memo:'기존'},
      {id:'X2',name:'거래처 A · X2',company:'p1',date:plus(day,-3),amount:30000,memo:''},
      {id:'X3',name:'거래처 B · X3',company:'p2',date:plus(day,-4),amount:30000,memo:''}],
    links:[{id:'K1',sale:'X1',amount:10000},{id:'K2',sale:'X1',amount:4000},{id:'K3',sale:'X2',amount:18000}],
    credits:[{id:'N1',company:'p1',date:day,amount:-30000},{id:'N2',company:'p2',date:day,amount:-30000}]
  };
};
const site=(d:Data,k:string|number)=>d.sites.find(r=>r.id===k)?.name||'현장 미확인';
const tender=['estimate'],billing=['transaction'];
export const sales:Tasks={
  S037:build(['materials','trades'],seed,({day,data:d,narrow})=>{
    const pairs=group([...d.movements,...d.loans].map(r=>({...r,pair:JSON.stringify([r.site,r.item])})),'pair');
    const rows=pairs.map(({items:[x]})=>{
      const moves=d.movements.filter(m=>m.site===x.site&&m.item===x.item);
      const loans=d.loans.filter(l=>l.site===x.site&&l.item===x.item);
      const stock=sum(moves,'in')-sum(moves,'out');
      const balances:Data[string]=loans.map(l=>({...l,left:+l.qty-sum(d.returns.filter(r=>r.loan===l.id),'qty')}));
      const open=balances.filter(r=>r.left>0),late=open.filter(l=>l.due<day);
      return [site(d,x.site),x.item,stock,sum(open,'left'),sum(late,'left'),(narrow?late:open).map(l=>l.id+' · '+l.due).join(', ')||'없음'];
    });
    return table('현장별 재고와 대여',day+' 기준 · 입출고 재고와 대여 잔량은 별도입니다.','현장|품목|재고|미반납|기한 경과|대여 근거',rows.filter(r=>!narrow||+r[4]>0));
  }),
  S040:build(['outbound'],seed,({data:d,f,narrow})=>{
    const selected=d.slips.filter(s=>ids(f.slips).includes(s.id)),targets=ids(f.sites);
    const sites=d.sites.filter(r=>selected.some(c=>c.site===r.id));
    const rows=selected.filter(s=>!narrow&&!targets.length||targets.includes(String(s.site)));
    const ready=!narrow||targets.length===2;
    return table('출고 확인서 분류',ready?rows.length+'장 선택 · 출고 ID당 한 번만 포함':'두 현장을 지정하세요.',
      '현장|장수|수량|출고 확인서',ready?group(rows,'site').map(b=>[site(d,b.id),b.items.length,sum(b.items,'qty'),b.items.map(t=>t.id).join(', ')]):[],
      [pick('slips','출고 확인서',d.slips,'name',true),pick('sites','현장',sites,'name',true)]);
  }),
  S065:build(tender,seed,({data:d,f,narrow})=>{
    const lines=d.lines.filter(r=>r.doc===f.source),qty=number(f.qty);
    const copy:Data[string]=lines.map(r=>({...r,amount:(r.id===f.line&&qty?qty:+r.qty)*+r.price}));
    const total=sum(copy,'amount'),before=lines.reduce((n,r)=>n+(+r.qty*+r.price),0);
    const ok=qty>0&&lines.some(r=>r.id===f.line);
    return table('견적 복사본 · 수량 검토',ok?'품목별 수량 × 단가 · 원본 보존':'원본과 품목을 선택하고 새 수량을 입력하세요.',
      '품목|기존 수량|새 수량|단가|기존 금액|복사 금액',!lines.length||narrow&&!ok?[]:[
        ...copy.map(r=>[r.name,r.qty,r.id===f.line&&qty?qty:r.qty,r.price,+r.qty*+r.price,r.amount]),['공급가 합계','','','',before,total],
        ['부가세','','','',Math.floor(before/10),Math.floor(total/10)],['총액','','','',before+Math.floor(before/10),total+Math.floor(total/10)]],
      [pick('source','원본 견적',d.estimates),pick('line','변경할 품목',lines),entry('qty','바꿀 수량','새 수량')]);
  }),
  S067:build(tender,seed,({data:d,f,narrow})=>{
    const e=d.estimates.find(r=>r.id===f.source);
    const p=table('견적 공급자 변경안','공급자명만 수정합니다. 공급자 원장과 다른 문서는 유지됩니다.',
      '견적|기존 공급자|수정안',e&&(!narrow||f.vendor&&f.vendor!==e.vendor)?[[e.id,e.vendor,f.vendor||'입력 대기']]:[],
      [pick('source','견적 선택',d.estimates),entry('vendor','새 공급자명','가상 상호')]);
    if(e&&f.vendor&&f.vendor!==e.vendor)p.change={table:'estimates',replace:true,rows:[{...e,vendor:f.vendor}],description:e.id+'에만 공급자명 변경'};
    return p;
  },true),
  S068:build([...tender,...billing],seed,({data:d,f,narrow})=>{
    const list=d.sites.filter(s=>d.estimates.some(e=>e.site===s.id)&&d.trades.some(t=>t.site===s.id));
    const docs=list.filter(s=>f.source?f.source===s.id:!narrow).flatMap(s=>[
      ...d.estimates.filter(e=>e.site===s.id).map(e=>({doc:e,type:'견적서',items:d.lines.filter(l=>l.doc===e.id)})),
      ...d.trades.filter(e=>e.site===s.id).map(e=>({doc:e,type:'거래명세표',items:[e]}))
    ]);
    const plan=table('현장별 문서 묶음','실습 문서 원본을 현장 ID와 문서 종류 순서로 묶습니다.','현장|종류|문서|공급자|공급가',
      docs.map(x=>[site(d,x.doc.site),x.type,x.doc.id,x.doc.vendor,x.items.reduce((n,t)=>n+(+t.qty*+t.price),0)]),[pick('source','현장 지정',list)]);
    if(docs.length&&docs.every(x=>x.items.length)){
      plan.file='pdf';
      plan.pages=docs.map(({doc,type,items})=>({title:type+' '+doc.id,note:site(d,doc.site)+' · '+doc.vendor+' · '+doc.date,
        columns:['품목','수량','단가','공급가'],rows:items.map(r=>[r.name,r.qty,r.price,+r.qty*+r.price]),
        total:['합계','','',items.reduce((a,x)=>a+(+x.qty*+x.price),0)]}));
    }
    return plan;
  }),
  S066:build(billing,seed,({data:d,narrow})=>{
    const rows=group(d.progress.map(r=>({...r,k:JSON.stringify([r.site,r.month,r.contract])})),'k').map(({items})=>{
      const r=items[0],b=d.issued.filter(c=>c.site===r.site&&c.month===r.month&&c.contract===r.contract);
      const total=sum(items,'amount'),billed=sum(b,'amount');
      return [site(d,r.site),r.month,r.contract,total,billed,total-billed,[...items,...b].map(x=>x.id).join(', ')];
    });
    const orphan=d.issued.filter(c=>!d.progress.some(r=>c.site===r.site&&c.month===r.month&&c.contract===r.contract));
    for(const {items} of group(orphan.map(c=>({...c,k:JSON.stringify([c.site,c.month,c.contract])})),'k')){
      const [r]=items;
      rows.push([site(d,r.site),r.month,r.contract,'기성 근거 미연결',sum(items,'amount'),'확인 필요',items.map(x=>x.id).join(', ')]);
    }
    return table('기성과 청구액 대조','계약·현장·기간이 같은 청구를 합산했습니다.','현장|월|계약|기성|누적 청구|미청구|근거',rows.filter(r=>!narrow||+r[5]>0));
  }),
  S062:build(billing,seed,({data:d,narrow})=>{
    const rows=d.credits.map(c=>{
      const list=d.sales.filter(x=>x.company===c.company&&x.date<=c.date&&x.amount===-c.amount);
      return [c.id,c.company,c.date,c.amount,list.length,list.map(r=>r.id+' · '+r.date+' · '+r.amount).join(', ')||'근거 없음'];
    });
    return table('마이너스 계산서 원거래 후보','같은 거래처의 선행 거래와 절댓값 일치 · 연결 미실행','계산서|거래처|일자|금액|후보 수|원거래 근거',rows.filter(r=>!narrow||r[4]===2));
  }),
  S063:build(billing,seed,({data:d,f})=>{
    const row=d.sales.find(s=>s.id===f.source),links=d.links.filter(x=>x.sale===row?.id);
    const balance=row?+row.amount-sum(links,'amount'):0,proof=links.map(x=>x.id+' · '+x.amount).join(', ')||'연결 없음';
    const p=table('매출 메모 수정','입금 연결과 잔액을 유지하고 선택한 매출의 메모만 바꿉니다.','항목|이전|이후',
      row?[['메모',row.memo,f.memo||row.memo],['입금',proof,proof],['잔액',balance,balance]]:[],
      [pick('source','대상 매출',d.sales),entry('memo','새 메모','변경할 메모')]);
    if(row&&f.memo&&row.memo!==f.memo)p.change={table:'sales',replace:true,rows:[{...row,memo:f.memo}],description:row.id+' · 매출 메모 1건 변경'};
    return p;
  },true)
};
