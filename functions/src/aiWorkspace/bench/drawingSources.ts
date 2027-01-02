import {check} from '../menuReports/table';
import {checkedOriginal,practiceOriginal,Revision} from './issued';
import type {Data,Plan} from './model';

export type EvidencePreview={id:string;caption:string;png:string;digest:string};
type Page=EvidencePreview & {version:Revision;page:number;location:string;text:string};
const clean=(value:string)=>value.normalize('NFKC').replace(/\s/g,'');
async function load(tx:FirebaseFirestore.Transaction,uid:string,version:Revision):Promise<Page[]>{
  const original=checkedOriginal(await tx.get(practiceOriginal(version)),uid,version);
  const {PDFParse}=await import('pdf-parse');
  const pdf=new PDFParse({data:Uint8Array.from(original.bytes)});
  try{
    const doc=await pdf.getText();
    check(doc.total===original.pages&&doc.pages.length===original.pages,'도면 페이지 수를 확인할 수 없습니다.');
    const images=await pdf.getScreenshot({desiredWidth:440,imageDataUrl:false,imageBuffer:true});
    return doc.pages.map((p,i)=>{
      const page=i+1,location=i===0?'P1-A':'P1-B';
      const text=clean(p.text);
      check(text.includes('구획도D1'+version)&&text.includes(location),'원본에서 판본과 구역을 확인할 수 없습니다.');
      const matches=images.pages.filter(screen=>screen.pageNumber===page);
      check(matches.length===1&&matches[0].data?.length>0,'원본 페이지를 표시할 수 없습니다.');
      return {id:'D1-'+version+'-'+page,version,page,location,text:p.text,
        caption:'D1 · '+version+' · '+page+'쪽 · '+location,png:Buffer.from(matches[0].data).toString('base64'),digest:original.digest};
    });
  }finally{await pdf.destroy();}
}

// The exercise supports one two-page drawing. The document number and edition must match
// the catalog AND the actual page. An index entry by itself never proves a modification.
export async function drawingSources(tx:FirebaseFirestore.Transaction,uid:string,job:string,d:Data){
  if(job!=='S077'&&job!=='S080')return undefined;
  const allowed=d.drawings.filter(x=>x.allowed===1);
  check(allowed.length===1&&allowed[0].id==='D1'&&allowed[0].issued==='V1'&&allowed[0].latest==='V2'&&
    d.drawings.filter(x=>x.id==='D1').length===1,'열람할 도면과 최신·발행 판본을 다시 확인하세요.');
  const pages=[...await load(tx,uid,'V1'),...await load(tx,uid,'V2')];
  const data={...d,sections:d.sections.map(r=>{
    const p=pages.find(x=>r.file==='D1'&&x.version===r.rev&&x.location===r.ref);
    const exact=p&&r.value&&p.text.split('\n').some(s=>clean(s)===clean(r.ref+String(r.value)));
    return {...r,value:exact?r.value:'',page:exact?p!.page:0};
  })};
  return {data,visible:(plan:Plan):EvidencePreview[]=>pages.filter(page=>plan.rows.some(row=>
    (job==='S077'?row[1]:row[3])===page.location)).sort((a,b)=>a.page-b.page).map(({id,caption,png,digest})=>({id,caption,png,digest}))};
}
