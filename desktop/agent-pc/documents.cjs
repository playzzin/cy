'use strict';
const {createRequire}=require('node:module');
const path=require('node:path');
const readFile=require('node:fs/promises').readFile;
const dep=createRequire(path.resolve(__dirname,'../../functions/package.json'));
const headings=['일자','현장','소속팀','작업자','공수','단가','노무비','경비','합계'];
const money=n=>n.toLocaleString('ko-KR');
function lines(report){
  const result=report.sheets.flatMap(s=>s.rows.map(r=>[r.date,s.name,r.teamName,r.workerName,r.manDay,r.billingUnitPrice,
    r.billingAmount,r.expense,r.billingAmount+r.expense]));
  const sum=i=>result.reduce((a,r)=>a+r[i],0);
  if(!result.length||result.length!==report.count||report.filter.accounts||report.filter.direction!=='external'||
    result.some(r=>Math.round(r[4]*r[5])!==r[6])||Math.round(sum(4)*1000)!==Math.round(report.days*1000)||
    sum(6)!==report.amount||sum(7)!==report.extra||sum(8)!==report.amount+report.extra)throw Error('ledger mismatch');
  return result;
}
function label(report){
  const {month,team}=report.filter;
  return month+'  외부지원 노무내역서 · '+(team==='all'?'전체 팀':team.slice(1)+'팀');
}
const summary=r=>r.count+'건 · '+r.workers+'명 · '+r.days+'공수 · 노무비 '+money(r.amount)+'원 · 경비 '+money(r.extra)+'원 · 합계 '+money(r.amount+r.extra)+'원';
function excelTotalsMatch(report,actual){
  const all=lines(report);
  const sheets=[all,...report.sheets.map(s=>all.filter(r=>r[1]===s.name))];
  return Array.isArray(actual)&&actual.length===sheets.length&&sheets.every((rows,index)=>{
    const sum=i=>rows.reduce((a,r)=>a+r[i],0),v=actual[index];
    return v?.rows===rows.length&&v.days===Math.round(sum(4)*1000)/1000&&v.wages===sum(6)&&
      v.expenses===sum(7)&&v.total===sum(8);
  });
}
async function excel(report){
  const ExcelJS=dep('exceljs'),book=new ExcelJS.Workbook(),all=lines(report);
  const tabs=[['전체',all],...report.sheets.map(s=>[s.name,all.filter(r=>r[1]===s.name)])];
  for(const [title,rows] of tabs){
    const sheet=book.addWorksheet(title,{views:[{state:'frozen',ySplit:4}],pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:4'}});
    [17,15,14,22,10,17,19,16,20].forEach((w,i)=>sheet.getColumn(i+1).width=w);
    sheet.mergeCells('A1:I1');sheet.getCell('A1').value=label(report);
    sheet.mergeCells('A2:I2');sheet.getCell('A2').value='청연 ERP   /   가상 자료 전용   ·   '+title+'   /   계좌 제외';
    sheet.addRow([]);sheet.addRow(headings);sheet.addRows(rows);
    const sum=i=>rows.reduce((a,r)=>a+r[i],0);
    sheet.addRow(['합계','','','',Math.round(sum(4)*1000)/1000,'',sum(6),sum(7),sum(8)]);
    sheet.eachRow((row,n)=>{
      const head=n===1||n===4,total=n===rows.length+5;
      row.height=n===1?36:24;
      row.eachCell((cell,i)=>{
        cell.font={name:'맑은 고딕',size:n===1?16:10,bold:head||total,color:{argb:head?'FFFFFFFF':'FF123347'}};
        cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:n===1?'FF102F44':n===4?'FF006B63':total?'FFCCF5E7':n%2?'FFF2F7FA':'FFFFFFFF'}};
        cell.alignment={vertical:'middle',horizontal:n<3?'left':i>=5&&n!==4?'right':'center',indent:n<3||i>=5?1:0};
        if(n>4&&i>5)cell.numFmt='#,##0';
      });
    });
  }
  const file=Buffer.from(await book.xlsx.writeBuffer()),check=new ExcelJS.Workbook();
  await check.xlsx.load(file);
  for(const [title,rows] of tabs){
    const sheet=check.getWorksheet(title);
    if(!sheet||sheet.rowCount!==rows.length+5||rows.some((r,i)=>r.some((v,j)=>sheet.getCell(i+5,j+1).value!==v))||
       sheet.getCell(rows.length+5,9).value!==rows.reduce((a,r)=>a+r[8],0))throw Error('workbook readback');
  }
  return file;
}
async function pdf(report){
  const {PDFDocument,rgb}=dep('pdf-lib');
  const doc=await PDFDocument.create();
  doc.registerFontkit(dep('@pdf-lib/fontkit'));
  const fontFile=process.platform==='win32'?'C:/Windows/Fonts/malgun.ttf':path.resolve(__dirname,'../../src/assets/fonts/baemin/BMJUA_otf.otf');
  const font=await doc.embedFont(await readFile(fontFile),{subset:true});
  doc.setTitle(label(report));doc.setAuthor('CY ERP LAB');
  const rows=lines(report),count=Math.ceil(rows.length/14);
  const navy=rgb(.06,.18,.27),teal=rgb(.01,.40,.38),muted=rgb(.28,.38,.47),white=rgb(1,1,1);
  for(let i=0;i<count;i++){
    const page=doc.addPage([842,595]);
    const text=(s,x,y,size=10,color=navy,align=false)=>{
      const value=String(s);
      page.drawText(value,{x:align?x-font.widthOfTextAtSize(value,size):x,y,size,color,font});
    };
    const bar=(y,h,color)=>page.drawRectangle({x:32,y,width:778,height:h,color});
    text('CY  /  청연 ERP      가상 자료',34,550,11,teal);
    text('외부지원   /   계좌 정보 제외',807,550,10,muted,true);
    text(label(report),32,505,24);text(summary(report),34,474,12,teal);
    const columns=[43,138,207,270,430,517,613,700,799];
    bar(423,30,navy);
    headings.forEach((h,j)=>text(h,columns[j],434,10,white,j>=4));
    rows.slice(i*14,i*14+14).forEach((row,index)=>{
      const y=403-index*23;
      if(!(index%2))bar(y-4,22,rgb(.94,.97,.98));
      row.forEach((v,j)=>text(j>4?money(v):v,columns[j],y+2,10,j===8?teal:navy,j>=4));
    });
    if(i===count-1){
      const y=378-(rows.length-i*14)*23;
      bar(y,34,rgb(.83,.96,.93));
      text('전체 합계',42,y+12,11,teal);text(report.days+'공수',430,y+12,11,teal,true);
      [report.amount,report.extra,report.amount+report.extra].forEach((v,k)=>text(money(v),columns[k+6],y+12,11,teal,true));
    }
    text('실습용 문서   ·   월별 가상 출력일보 기준',33,27,9,muted);
    text((i+1)+' / '+count,808,27,10,muted,true);
  }
  const file=Buffer.from(await doc.save());
  if((await PDFDocument.load(file)).getPageCount()!==count)throw Error('PDF readback');
  return file;
}
module.exports={excel,pdf,summary,label,lines,excelTotalsMatch};
