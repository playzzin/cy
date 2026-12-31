import * as admin from 'firebase-admin';
import {Asset,Bill,catalog,Choice,endOf,Evidence,Line,order,practice} from './model';
import {lab,refFor,scoped} from './store';

export function fixture(info:Choice):Asset{
  const {id,kind}=info;
  const sources:Evidence[]=[],bills:Bill[]=[];
  const months=['2026-10','2026-11','2026-12','2027-01','2027-02'];
  for(const month of months){
    const items:Line[]=[],future=month==='2027-02';
    const code=id+'-'+month;
    const add=(field:string,label:string,amount:number,day='')=>{
      const sourceId=code+'-'+items.length;
      const date=day?month+'-'+day:'';
      const unknown=info.attention&&month==='2026-12'&&!!day;
      sources.push({id:sourceId,field,month,amount,...(date&&!unknown?{date}:{})});
      items.push({id:sourceId+'-line',label,amount,field,sourceId,type:day?'VARIABLE':'FIXED',
        sourceType:kind==='room'?'utility_ledger':kind==='vehicle'?'vehicle_ledger':'card_ledger',
        ...(!unknown?{sourceStartDate:date||month+'-01',sourceEndDate:date||endOf(month)}:{})});
    };
    if(kind==='room'){
      add('rent','월세',830000);add('electricity','전기',21410);add('gas','가스',33980);
    }else if(kind==='vehicle'){
      add('rent','차량 월정액',520100);add('expense','주유비',30000,'05');add('expense','통행료',50000,'20');
    }else if(info.attention)add('purchase','영수증 대조 필요',17000,'07');
    else{
      add('purchase','현장 식대',12000,'05');add('purchase','소모품',34000,'15');
    }
    const teamId=future?'BT-T3':'BT-T1';
    bills.push({id:code+'-'+teamId,teamId,issuedToType:'team',yearMonth:month,
      status:month<'2026-12'||(info.attention&&month==='2027-01')?'CONFIRMED':'DRAFT',lineItems:items,
      totalAmount:items.reduce((n,l)=>n+l.amount,0)});
  }
  return {...info,sources,bills,history:[
    {teamId:'BT-T1',startDate:'2026-10-01',endDate:'2027-01-31'},
    {teamId:'BT-T3',startDate:'2027-02-01',endDate:'2027-12-31'}]};
}

export async function seedTransfer(){
  const root=lab(),records:{ref:FirebaseFirestore.DocumentReference;data:object}[]=[];
  for(const item of catalog)records.push({ref:refFor(item.id),data:fixture(item)});
  order.forEach((id,i)=>records.push({ref:root.collection('teams').doc(id),data:{name:(i+1)+'팀',status:'active'}}));
  records.push({ref:root.collection('system_configs').doc('team_settlement_2026-12__BT-T3'),
    data:{data:{yearMonth:'2026-12',teamId:'BT-T3',status:'confirmed',confirmedAt:'2026-12-31'}}});
  return admin.firestore().runTransaction(async tx=>{
    const docs=await tx.getAll(...records.map(r=>r.ref));
    if(docs.every(d=>scoped(d.data())))return 0;
    if(docs.some(d=>d.exists))throw Error('Existing practice data. No writes.');
    records.forEach(r=>tx.create(r.ref,{...r.data,companyId:'home',practice}));
    return records.length;
  });
}
