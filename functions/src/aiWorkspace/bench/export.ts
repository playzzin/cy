import {generateFile} from '../menuReports/formats';
import {check} from '../menuReports/table';
import {Plan} from './model';

// Only the frozen, server-computed view passes here. No requested cell values are trusted.
export async function exportReview(job:string,day:string,revision:number,plan:Plan){
  const {rows,columns,file,title,note}=plan;
  check(file&&rows.length&&rows.every(r=>r.length===columns.length));
  const bytes=await generateFile({
    key:'daily',title,day,note,criteria:day+' · 원장 버전 '+revision,scope:{month:day.slice(0,7),team:'',site:''},
    path:'가상 원장 '+job,proof:'',issuer:'DEV',teams:[],sites:[],periods:[],columns:columns.map(label=>({label})),
    rows:rows.slice(0,-1).map((cells,i)=>({id:String(i),cells})),totals:rows[rows.length-1]
  },file,'','');
  return {fileName:'CY_실습_'+job+'_'+day+'.'+file,contentType:file==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',base64:bytes.toString('base64')};
}
