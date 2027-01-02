import {generateFile} from '../menuReports/formats';
import {check} from '../menuReports/table';
import {Plan} from './model';
import {PDFDocument} from 'pdf-lib';

// Only the frozen, server-computed view passes here. No requested cell values are trusted.
export async function exportReview(job:string,day:string,revision:number,plan:Plan){
  const {rows,columns,file,title,note}=plan;
  check(file&&rows.length&&rows.every(r=>r.length===columns.length));
  const render=(title:string,note:string,columns:string[],rows:Plan['rows'])=>generateFile({
    key:'daily',title,day,note,criteria:day+' · 원장 버전 '+revision,scope:{month:day.slice(0,7),team:'',site:''},
    path:'가상 원장 '+job,proof:'',issuer:'DEV',teams:[],sites:[],periods:[],columns:columns.map(label=>({label})),
    rows:rows.slice(0,-1).map((cells,i)=>({id:String(i),cells})),totals:rows[rows.length-1]
  },file,'','');
  const merge=async()=>{
    check(file==='pdf'&&plan.pages&&plan.pages.length>0&&plan.pages.length<=30);
    const output=await PDFDocument.create();
    for(const page of plan.pages){
      if(job==='S079'){
        const issued=page.issued;
        check(issued?.bytes&&issued.pages&&issued.digest,'원본 PDF가 확인되지 않았습니다.');
        const source=await PDFDocument.load(issued.bytes);
        check(source.getPageCount()===issued.pages,'발행본 쪽수가 달라졌습니다.');
        for(const sheet of await output.copyPages(source,source.getPageIndices()))output.addPage(sheet);
      }
      check(page.rows.length&&page.total.length===page.columns.length&&page.rows.every(r=>r.length===page.columns.length));
      const original=await PDFDocument.load(await render(page.title,page.note,page.columns,[...page.rows,page.total]));
      for(const sheet of await output.copyPages(original,original.getPageIndices()))output.addPage(sheet);
    }
    output.setTitle('가상 자료 · '+title);
    const merged=Buffer.from(await output.save());
    check(merged.length<5*1024*1024&&(await PDFDocument.load(merged)).getPageCount()===output.getPageCount());
    return merged;
  };
  const bytes=plan.pages?await merge():await render(title,note,columns,rows);
  return {fileName:'CY_실습_'+job+'_'+day+'.'+file,contentType:file==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',base64:bytes.toString('base64')};
}
