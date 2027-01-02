// Only these server-issued practice sheets can be read. Master data and earlier
// deliveries are separate records in the local emulator, never Gemini output.
export const siteId = 'm9-yard';
export const siteName = '가상 한빛현장';
export const supplier = '가상 새봄자재';
export const practice = 'material-receiving-v1';
export const categories = ['mixed', 'normal', 'repeat'] as const;
export type Category = typeof categories[number];
export type Item = {itemName:string; spec:string; unit:string; quantity:number; unitPrice:number};
export type Line = Item & {line:number};
export type Ticket = {
  invoice:string; order:string; site:string; supplier:string; date:string; rows:Line[];
};
export const catalog = [
  {id:'m9-horizontal', itemName:'수평재', spec:'1800 mm', unit:'EA'},
  {id:'m9-upright', itemName:'수직재', spec:'1900 mm', unit:'EA'},
  {id:'m9-base', itemName:'잭베이스', spec:'600 mm', unit:'EA'},
  {id:'m9-brace', itemName:'가새재', spec:'2100 mm', unit:'EA'},
  {id:'m9-deck', itemName:'안전발판', spec:'500 x 1800 mm', unit:'EA'},
  {id:'m9-head', itemName:'유헤드', spec:'600 mm', unit:'EA'},
];
export const ordered = [
  {materialId:'m9-horizontal', quantity:30, unit:'EA', unitPrice:2500},
  {materialId:'m9-upright', quantity:20, unit:'EA', unitPrice:4500},
  {materialId:'m9-base', quantity:8, unit:'EA', unitPrice:3500},
  {materialId:'m9-brace', quantity:24, unit:'EA', unitPrice:3200},
  {materialId:'m9-deck', quantity:15, unit:'EA', unitPrice:9200}
];
const base = [
  ['수평재','1800 mm','EA',12,2500],
  ['수직재','1900 mm','EA',8,4500],
] as const;
const exceptions = [
  ['잭베이스','600 mm','EA',6,3500],
  ['가새재','2100 mm','BOX',2,3200],
  ['안전발판','500 x 1200 mm','EA',3,9200],
  ['유헤드','600 mm','EA',4,4100],
] as const;

export const samples:Record<string,Category> = {'9101':'mixed','9102':'normal','9103':'repeat'};
export function ticket(serial:string, kind:Category):Ticket {
  const lines = kind==='mixed' ? [...base,...exceptions] : [...base];
  return {invoice:'IN-'+serial, order:'PO-'+serial, site:siteName, supplier, date:'2026-12-30',
    rows:lines.map(([itemName,spec,unit,quantity,unitPrice],i)=>({line:i+1,itemName,spec,unit,quantity,unitPrice}))};
}

export async function slipImage(sheet:Ticket) {
  const {createCanvas,GlobalFonts} = await import('@napi-rs/canvas');
  if(!GlobalFonts.has('CY Slip')){
    const font=require.resolve('@fontsource/noto-sans-kr/files/noto-sans-kr-korean-500-normal.woff');
    GlobalFonts.registerFromPath(font,'CY Slip');
  }
  const w=1160, footer=324+sheet.rows.length*70, h=footer+136;
  const canvas=createCanvas(w,h), ctx=canvas.getContext('2d');
  function fill(color:string,x:number,y:number,width:number,height:number){
    ctx.fillStyle=color;ctx.fillRect(x,y,width,height);
  }
  function print(value:string,x:number,y:number,size=29,color='#17344d'){
    ctx.fillStyle=color;ctx.font=size+'px "CY Slip", "Malgun Gothic", sans-serif';ctx.fillText(value,x,y);
  }
  fill('#ffffff',0,0,w,h);fill('#123753',0,0,w,12);
  print('자재 납품 전표',48,86,46);
  print('가상 자료',914,81,34,'#11665b');
  print('전표번호   '+sheet.invoice,48,154);
  print('주문번호   '+sheet.order,592,154);
  print('납품현장   '+sheet.site,48,210);
  print('납품일자   '+sheet.date,592,210);
  const x=[52,142,363,707,848,991];
  fill('#e8f0f6',40,251,w-80,66);
  ['순번','품명','규격','단위','수량','단가'].forEach((s,i)=>print(s,x[i],295,27));
  sheet.rows.forEach((r,i)=>{
    const top=317+i*70;
    [r.line,r.itemName,r.spec,r.unit,r.quantity,r.unitPrice].forEach((s,j)=>print(String(s),x[j],top+46));
    fill('#d1dfea',40,top+68,w-80,2);
  });
  print('공급처   '+sheet.supplier,48,footer+56);
  print('청연 ERP 실습 전용   ·   실제 거래 증빙으로 사용할 수 없습니다.',48,footer+107,24,'#516c80');
  return canvas.toBuffer('image/png').toString('base64');
}
