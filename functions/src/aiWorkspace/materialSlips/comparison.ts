import {Ticket, Line} from './samples';

type Master={id:string; itemName:string; spec:string; unit:string};
type OrderLine={materialId:string; unit:string; quantity:number; unitPrice:number};
type Delivery={id:string; materialId:string; invoiceNumber?:string; orderNumber?:string; quantity:number; unit:string};
export type Match={line:number; materialId:string; ordered:number|null; received:number|null;
  remaining:number|null; issue:string; registered:boolean; amount:number};
const norm=(s:unknown)=>typeof s==='string'?s.normalize('NFKC').replace(/\s+/g,'').toUpperCase():'';
const spec=(s:unknown)=>norm(s).replace(/[×＊*]/g,'X');
const positive=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<=1e12;
const price=(n:unknown)=>n===0||positive(n);
const equalLine=(a:Line,b:Line)=>b&&a.line===b.line&&norm(a.itemName)===norm(b.itemName)&&
  spec(a.spec)===spec(b.spec)&&norm(a.unit)===norm(b.unit)&&a.quantity===b.quantity&&a.unitPrice===b.unitPrice;

// The synthetic source is an independent safety check, never replaced by inferred quantities.
export function unreadable(sheet:Ticket, read:Ticket):number[]|null {
  if(!read || norm(read.invoice)!==norm(sheet.invoice)||norm(read.order)!==norm(sheet.order)||
    norm(read.site)!==norm(sheet.site)||norm(read.supplier)!==norm(sheet.supplier)||read.date!==sheet.date||
    !Array.isArray(read.rows)||read.rows.length!==sheet.rows.length) return null;
  return sheet.rows.filter((r,i)=>!equalLine(r,read.rows[i])).map(r=>r.line);
}

export function reconcile(sheet:Ticket, masters:Master[], order:OrderLine[], ledger:Delivery[], uncertain:number[]=[]):Match[] {
  return sheet.rows.map(r=>{
    const record:Match={line:r.line,materialId:'',ordered:null,received:null,remaining:null,
      registered:false,issue:'',amount:r.quantity*r.unitPrice};
    const stop=(issue:string)=>({...record,issue});
    if(uncertain.includes(r.line))return stop('판독값 불일치 · 원본 대조 필요');
    if(!norm(r.itemName)||!spec(r.spec)||!norm(r.unit)||!positive(r.quantity)||!price(r.unitPrice)||
      !price(record.amount))return stop('수량·단가 또는 규격 확인 필요');
    const exact=masters.filter(m=>norm(m.itemName)===norm(r.itemName)&&spec(m.spec)===spec(r.spec));
    if(!exact.length)return stop('일치하는 품명·규격 없음');
    if(exact.length!==1)return stop('같은 규격의 자재가 여러 건');
    const m=exact[0];
    record.materialId=m.id;
    if(sheet.rows.filter(l=>norm(l.itemName)===norm(r.itemName)&&spec(l.spec)===spec(r.spec)).length>1)
      return stop('한 전표에 같은 품목이 여러 건');
    const orders=order.filter(o=>o.materialId===m.id);
    if(!orders.length)return stop('주문서에 없는 품목');
    if(orders.length!==1||!positive(orders[0].quantity))return stop('주문 수량 확인 필요');
    const o=orders[0];
    record.ordered=o.quantity;
    const items=ledger.filter(l=>l.materialId===m.id);
    const previous=items.filter(l=>l.orderNumber===sheet.order);
    if(items.some(l=>!l.orderNumber))return stop('주문 미연결 입고 확인 필요');
    if(previous.some(l=>!positive(l.quantity)||norm(l.unit)!==norm(o.unit)))return stop('이전 입고 수량·단위 확인 필요');
    const received=previous.reduce((sum,l)=>sum+l.quantity,0);
    if(!Number.isSafeInteger(received))return stop('이전 입고 수량 확인 필요');
    record.received=received;
    record.remaining=o.quantity-received;
    const duplicates=items.filter(l=>norm(l.invoiceNumber)===norm(sheet.invoice));
    if(duplicates.length){
      record.registered=true;
      return stop('이미 입고된 전표·품목');
    }
    if(norm(m.unit)!==norm(r.unit)||norm(o.unit)!==norm(r.unit))return stop('단위 다름 · 주문 '+o.unit);
    if(!price(o.unitPrice)||r.unitPrice!==o.unitPrice)return stop('주문 단가 불일치');
    if(r.quantity>record.remaining)return stop('주문 잔량 '+record.remaining+' '+o.unit+' 초과');
    return record;
  });
}

export function selectRows(sheet:Ticket, matches:Match[], lines:unknown){
  if(!Array.isArray(lines)||!lines.length||lines.length>sheet.rows.length||
    new Set(lines).size!==lines.length||!lines.every(v=>Number.isInteger(v)))return null;
  const rows=sheet.rows.filter(r=>lines.includes(r.line)).map(r=>{
    const match=matches.find(m=>m.line===r.line);
    return match&&!match.issue&&match.materialId?{...r,...match}:null;
  });
  if(rows.length!==lines.length||rows.some(r=>!r))return null;
  const amount=rows.reduce((n,r)=>n+r.amount,0);
  return Number.isSafeInteger(amount)?{rows,amount}:null;
}
