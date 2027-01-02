// Plain in-memory test books. Only data from the existing ERP fixtures is imported.
// Selection, navigation and answers are not provided to the model.
const { sample, teams, sites, shift, monthAt } = require('../../functions/lib/aiWorkspace/monthlySupport/ledger');
const { catalog, ordered } = require('../../functions/lib/aiWorkspace/materialSlips/samples');

module.exports = function fixtures(now=Date.now()) {
  const month=monthAt(now), last=shift(month,-1);
  const label=(rows,id)=>rows.find(x=>x.id===id)?.name||'외부';
  const support=[last,month].flatMap((m,index)=>sample(m,index+1).entries.filter(e=>e.from!==e.to).map(e=>{
    const incoming=e.from==='outside';
    return {월:m,번호:e.id,일자:e.day+'일',구분:incoming?'외부지원 온 곳':e.to==='outside'?'외부지원 간 곳':'내부지원',
      팀:label(teams,incoming?e.to:e.from),현장:label(sites,e.site),작업자:e.worker,공수:e.units,
      단가:e.rate,노무비:e.units*e.rate,경비:e.expense,합계:e.units*e.rate+e.expense};
  }));
  const stock=ordered.map((line,i)=>{
    const { itemName,spec }=catalog.find(x=>x.id===line.materialId);
    const received=[24,20,8,17,10][i];
    return {번호:'M'+(i+1),품명:itemName,규격:spec,발주:line.quantity,입고:received,미입고:line.quantity-received,단가:line.unitPrice,발주금액:line.quantity*line.unitPrice};
  });
  const expense=[
    ['E1','1팀','A현장','식대',15000,'대기','있음'],['E2','1팀','B현장','유류비',30000,'대기','없음'],
    ['E3','2팀','B현장','식대',12000,'대기','있음'],['E4','1팀','A현장','식대',45000,'승인','있음'],
    ['E5','3팀','C현장','운반비',33000,'승인','없음'],['E6','2팀','A현장','유류비',19000,'승인','있음']
  ].map(([번호,팀,현장,항목,금액,상태,영수증])=>({번호,팀,현장,항목,금액,상태,영수증}));
  const invoices=[
    ['B1','가상해솔','A현장',930000,850000],['B2','가상동림','B현장',750000,750000],
    ['B3','가상해솔','C현장',440000,395000],['B4','가상한빛','A현장',610000,400000],
    ['B5','가상동림','C현장',520000,500000]
  ].map(([번호,거래처,현장,청구액,입금액])=>({번호,거래처,현장,청구액,입금액,잔액:청구액-입금액,상태:청구액===입금액?'완납':'미수'}));
  return {month, last, books:[
    {title:'지원 노무내역서',rows:support,filters:['월','구분','팀','현장'],sums:['공수','노무비','경비','합계']},
    {title:'경비대장',rows:expense,filters:['팀','현장','항목','상태','영수증'],sums:['금액']},
    {title:'매출·미수금',rows:invoices,filters:['거래처','현장','상태'],sums:['청구액','입금액','잔액']},
    {title:'자재 입고',rows:stock,filters:[],sums:['발주','입고','미입고','발주금액']}
  ]};
};
