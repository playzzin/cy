import ExcelJS from 'exceljs';
import {buildSupportRows} from '../../pages/payroll/utils/supportStatementRows';
import {downloadLaborStatementWorkbook,getMonthLastDay,LaborStatementDocument} from '../../pages/payroll/utils/laborStatementWorkbook';
import {Desk,directions,nameOf,Report} from './monthlySupportModel';

const check=(ok:boolean)=>{if(!ok)throw new Error('원본과 엑셀의 내용이 다릅니다. 파일을 다시 검토하세요.');};
export const fileName=(desk:Desk,r:Report)=>['가상',r.filter.month,directions[r.filter.direction],nameOf(desk,r.filter.team),
  r.filter.sites.length?r.sheets.map(s=>s.name).join('-'):'전체 현장',r.filter.accounts?'가상계좌 포함':'계좌 제외'].join('_')+'.xlsx';
export function documents(desk:Desk,report:Report):LaborStatementDocument[]{
  const {filter}=report;
  check(!!report.count&&(!filter.accounts||desk.canBank));
  return report.sheets.map(site=>{
    const rows=buildSupportRows(site.rows,entry=>filter.accounts?
      {bankName:'가상은행',bankOwner:entry.workerName,bankAccount:'000-0100-00'+entry.workerId.slice(1)}:{});
    check(rows.every(r=>!!r.workerId&&(!filter.accounts||!!(r.bankName&&r.bankOwner&&r.bankAccount))));
    return {
      month:filter.month,statementTitle:'가상 자료 · '+directions[filter.direction]+' 노무내역서 · '+nameOf(desk,filter.team),
      siteNameInput:site.name,rows,showBankColumn:filter.accounts,showBankUnderAddress:false,showBillingColumns:true,
      showTeamUnderName:true,isSplitView:false,masterBank:'',masterOwner:'',masterAccount:'',
      expenses:site.rows.filter(v=>v.expense).map(v=>({date:v.date,category:'가상 경비',amount:v.expense})),
    };
  });
}

// Reopen the serialized XLSX. This lab uses the one-line payroll form, with no identity data.
export async function verifyBytes(bytes:ArrayBuffer,desk:Desk,r:Report){
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const expected=documents(desk,r);
  check(workbook.worksheets.length===expected.length);
  let days=0,amount=0,extra=0;
  const ids=new Set<string>();
  expected.forEach((doc,index)=>{
    const site=r.sheets[index],sheet=workbook.worksheets[index],last=getMonthLastDay(doc.month);
    const col=last+5,footer=5+doc.rows.length;
    const cell=(row:number,num:number)=>sheet.getCell(row,num);
    const val=(row:number,num:number)=>cell(row,num).value;
    const result=(row:number,num:number)=>Number(cell(row,num).result);
    check(val(1,1)===doc.statementTitle&&val(2,5)==='현장명: '+site.name&&
      val(2,1)==='기간: '+doc.month+'-01 ~ '+doc.month+'-'+last);
    check(val(4,col+3)===(doc.showBankColumn?'은행':'지급구분'));
    check(sheet.columnCount===col+(doc.showBankColumn?6:3));
    doc.rows.forEach((row,i)=>{
      const n=i+5;
      check(val(n,1)===i+1&&val(n,2)===row.workerName+'\n'+row.teamName&&!val(n,3)&&!val(n,4));
      const key=site.rows.find(e=>e.workerName===row.workerName&&e.workerId===row.workerId);
      check(!!key);ids.add(row.workerId!);
      let work=0;
      for(let d=0;d<last;d++){
        const value=Number(row.days[d]);
        check((val(n,d+5)||0)===value);work+=value;
      }
      const rate=Number(row.unitPrice);
      check(result(n,col)===Math.round(work*1000)/1000&&val(n,col+1)===rate&&result(n,col+2)===Math.round(work*rate));
      if(doc.showBankColumn)check(val(n,col+3)===row.bankName&&val(n,col+4)===row.bankOwner&&val(n,col+5)===row.bankAccount);
    });
    check(result(footer,col)===site.days&&result(footer,col+2)===site.amount);
    const expenses=doc.expenses||[];
    expenses.forEach((line,i)=>check(val(footer+1+i,col+2)===line.amount));
    if(expenses.length)check(result(sheet.rowCount-1,col+2)===site.extra);
    check(result(sheet.rowCount,col+2)===site.amount+site.extra);
    days+=site.days;amount+=site.amount;extra+=site.extra;
  });
  check(ids.size===r.workers&&Math.round(days*1000)/1000===r.days&&amount===r.amount&&extra===r.extra);
}
export async function exportMonthly(desk:Desk,r:Report,verify:()=>Promise<void>){
  check(desk.canExport);
  await downloadLaborStatementWorkbook(documents(desk,r),fileName(desk,r),async checks=>{
    check(checks.length===r.sheets.length&&checks.every((v,i)=>v.days===r.sheets[i].days&&v.amount===r.sheets[i].amount&&
      v.total===r.sheets[i].amount+r.sheets[i].extra));
    await verify();
  },data=>verifyBytes(data,desk,r));
}
