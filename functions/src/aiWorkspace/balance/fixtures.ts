import * as admin from 'firebase-admin';
import {bucket,inLab,journal,lab,ledger} from './store';

export const sample={mode:'once' as const,base:'2026-10-15',asOf:'2026-11-11',partner:'all',time:''};
export async function seedBalance(){
  if(!inLab())throw Error('Local practice only');
  const db=admin.firestore(),writes=new Map<string,object>();
  const tags={practice:lab,companyId:'home',tenantKey:'cheongyeon'};
  const partners=['가상 한빛건설','가상 온누리산업','가상 솔빛건설','가상 다온건설','가상 한빛건설','가상 하늘산업','가상 바다건설']
    .map((name,i)=>({id:'BW-0'+(i+1),name}));
  const dates=[sample.base,'2026-11-04'];
  const store=(path:string,value:object)=>writes.set(path,{...tags,...value});
  store(bucket('sources').doc('catalog').path,{dates,partners});
  function row(id:string,p:number,total:number,paid=0,target=''){
    return {id:'BW-'+id,partnerId:partners[p-1].id,partnerName:partners[p-1].name,transactionType:'매출',siteName:'가상 실습 '+p+'현장',
      totalAmount:total,supplyAmount:Math.round(total/1.1),taxAmount:total-Math.round(total/1.1),paymentAmount:paid,date:total?'2026-10-01':'2026-10-12',
      matchedEntryId:target?'BW-'+target:'',deletedAt:'',description:'가상 미수금 변동 실습'};
  }
  const current=new Map([
    row('I101',1,1100000),row('P101',1,0,1100000,'I101'),
    row('I102',2,880000),row('P102',2,0,550000,'I102'),row('C102',2,-330000,0,'I102'),
    row('I103',3,660000),row('P103',3,0,660000,'I103'),
    row('I104',4,990000),row('P104',4,0,990000,'I104'),
    row('I105',5,1210000),row('P105',5,0,1210000,'I105'),
    row('I106',6,440000),row('I107',6,440000),row('P106',6,0,440000,'I106'),
    row('I108',7,330000)
  ].map(r=>[r.id,r]));
  const checkpoint=(day:string)=>store(bucket('sources').doc(day).path,{at:Date.parse(day+'T23:59:59.999+09:00'),rows:[...current.values()]});
  const edit=(day:string,after:ReturnType<typeof row>,audit=true)=>{
    const before=current.get(after.id)||null;
    const at=day+'T03:00:00.000Z',id='BW-LOG-'+after.id.slice(3);
    current.set(after.id,after);
    if(audit)store(journal+'/'+id,{id,entryId:after.id,transactionType:'매출',before,after,action:after.deletedAt?'deleted':before?'updated':'created',
      createdAt:admin.firestore.Timestamp.fromDate(new Date(at)),createdAtIso:at});
  };
  checkpoint(dates[0]);
  edit('2026-10-22',{...row('P101',1,0,1100000,'I101'),deletedAt:'2026-10-22T03:00:00.000Z'});
  edit('2026-10-29',row('C102',2,-110000,0,'I102'));
  edit('2026-11-03',row('I103',3,715000));
  checkpoint(dates[1]);
  edit('2026-11-05',{...row('P108',7,0,330000,'I108'),date:'2026-11-05'});
  edit('2026-11-07',row('P106',6,0,440000,'I107'));
  edit('2026-11-10',row('P104',4,0,770000,'I104'),false);
  for(const r of current.values())store(ledger+'/'+r.id,r);
  return db.runTransaction(async tx=>{
    const docs=await tx.getAll(...[...writes.keys()].map(path=>db.doc(path)));
    if(docs.every(d=>d.exists&&d.get('practice')===lab))return 0;
    if(docs.some(d=>d.exists))throw Error('Partial or conflicting demo set. Existing rows were preserved.');
    for(const [path,value] of writes)tx.create(db.doc(path),value);
    return writes.size;
  });
}
