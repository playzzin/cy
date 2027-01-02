import ExcelJS from 'exceljs/dist/exceljs.min.js';
import JSZip from 'jszip';
import { PDFDocument, PDFName } from 'pdf-lib';
import {clean} from './common.mjs';

const safe = x => typeof x==='number' ? x : (/^\s*[=+@-]/.test(x) ? "'"+x : String(x??''));
const range = r => r.from.replaceAll('-','.')+' – '+r.to.replaceAll('-','.');
const status = r => r.draft ? '검토 초안 · 미반영' : '조회용';
const source = r => r.sources.join(' · ');
const font = 'Pretendard, "Malgun Gothic", sans-serif';
function validate(r) {
  if (!r?.rows?.length || r.missing?.length || r.rows.length>20000 ||
    r.rows.some(line=>line.length!==r.columns.length||line.some(x=>typeof x!=='string'&&!Number.isFinite(x)))) throw Error('incomplete');
}
export async function excelBytes(r) {
  validate(r);
  const book=new ExcelJS.Workbook();
  const sheet=book.addWorksheet('청연 분석',{views:[{state:'frozen',ySplit:5}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0}});
  const size=r.columns.length;
  const title=[r.title+'    /    '+status(r),range(r)+'    ·    '+r.rows.length+'행','자료    '+source(r),r.note||'조회 시점 기준'];
  const width=v=>Array.from(String(v)).reduce((n,c)=>n+(c.charCodeAt(0)>255?2:1),0);
  title.forEach((t,i)=>{
    const row=sheet.addRow([safe(t)]);
    if (size>1) sheet.mergeCells(i+1,1,i+1,size);
    row.height=Math.max(i===0?36:i===3?56:28,Math.ceil(width(t)/(i===0?54:89))*20);
    const cell=row.getCell(1);
    cell.font={name:'맑은 고딕',bold:i===0,size:i?10:16,color:{argb:i?'FF374961':'FFFFFFFF'}};
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:i?'FFF0F5FA':'FF142E51'}};
    cell.alignment={indent:1,vertical:'middle',wrapText:true};
  });
  const header=sheet.addRow(r.columns);
  header.height=25;
  header.eachCell(cell=>{
    cell.font={bold:true,color:{argb:'FFFFFFFF'}};
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF146C6B'}};
    cell.alignment={vertical:'middle',horizontal:'center'};
  });
  sheet.autoFilter={from:{row:5,column:1},to:{row:5,column:size}};
  const widths=r.columns.map((name,i)=>Math.max(18,Math.ceil(108/size),Math.min(60,
    r.rows.reduce((w,row)=>Math.max(w,width(row[i])+5),width(name)+7))));
  widths.forEach((w,i)=>{sheet.getColumn(i+1).width=w;});
  for (const [i,values] of r.rows.entries()) {
    const line=sheet.addRow(values.map(safe));
    line.height=22*Math.max(1,...values.map((v,k)=>Math.ceil(width(v)/(widths[k]-4))));
    line.eachCell(cell=>{
      cell.alignment={vertical:'middle',wrapText:true};
      if (typeof cell.value==='number') cell.numFmt=Number.isInteger(cell.value)?'#,##0':'#,##0.0###';
      if (i%2) cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF1F6F9'}};
    });
  }
  return book.xlsx.writeBuffer();
}

export async function readAttachment(file,pdf=false) {
  if (!file || !file.size || file.size>(pdf?20:5)*1024*1024) throw Error('size');
  const buf=await file.arrayBuffer();
  if (pdf) {
    if (!/\.pdf$/i.test(file.name)||new TextDecoder().decode(buf.slice(0,5))!=='%PDF-') throw Error('pdf');
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buf));
    const sha=Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
    return {pdf:new Uint8Array(buf),sha};
  }
  if (!/\.xlsx$/i.test(file.name)) throw Error('xlsx');
  const zip=await JSZip.loadAsync(buf);
  const entries=Object.values(zip.files);
  if (entries.length>300 || !zip.files['xl/workbook.xml'] ||
    entries.some(e=>/vbaProject|externalLinks|embeddings/i.test(e.name)) ||
    entries.reduce((n,e)=>n+(e.dir?0:e._data.uncompressedSize),0)>20*1024*1024) throw Error('size');
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(buf);
  const headers=new Set(),rows=[];
  if (book.worksheets.length>10) throw Error('size');
  for (const sheet of book.worksheets) {
    if (sheet.state!=='visible'||!sheet.rowCount) continue;
    if (sheet.columnCount>80 || sheet.rowCount>2501) throw Error('size');
    const keys=new Map();
    sheet.getRow(1).eachCell((cell,col)=>{
      const key=typeof cell.value==='string'?cell.value.trim():'';
      if (!key||key.length>70||/^__|^constructor$|^prototype$/i.test(key)||[...keys.values()].includes(key)) throw Error('header');
      keys.set(col,key);
      headers.add(key);
    });
    sheet.eachRow((row,line)=>{
      if (line===1) return;
      const item=Object.create(null);
      item.__line=line; item.__sheet=sheet.name;
      row.eachCell((cell,col)=>{
        if (!keys.has(col)) throw Error('header');
        const v=cell.value;
        if (v instanceof Date) item[keys.get(col)]=v.toISOString().slice(0,10);
        else if (typeof v==='string'||typeof v==='number'||typeof v==='boolean') item[keys.get(col)]=v;
        else if (v!=null) throw Error('formula');
      });
      rows.push(item);
      if (rows.length>2500) throw Error('size');
    });
  }
  if (!headers.size||!rows.length) throw Error('header');
  return {headers:[...headers],rows};
}

function wrap(ctx,value,max) {
  const lines=[];
  let line='';
  const text=typeof value==='number'?value.toLocaleString('ko-KR',{maximumFractionDigits:4}):String(value);
  for(const word of text.match(/\S+|\s+/g)||[]){
    if(line&&ctx.measureText(line+word).width>max){lines.push(line.trimEnd());line='';}
    if(!line&&!word.trim())continue;
    if(ctx.measureText(word).width<=max)line+=word;
    else for(const ch of word){
      if(line&&ctx.measureText(line+ch).width>max){lines.push(line);line='';}
      line+=ch;
    }
  }
  lines.push(line);
  return lines;
}
export async function pdfBytes(r,makeCanvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h}),valid=()=>true) {
  validate(r);
  if (typeof document!=='undefined') await document.fonts?.ready;
  const doc=await PDFDocument.create();
  doc.setTitle(r.title+' · '+status(r));
  if (r.pdf) {
    const original=await PDFDocument.load(r.pdf);
    if (!original.getPageCount()||original.getPageCount()>150) throw Error('size');
    const pages=await doc.copyPages(original,original.getPageIndices());
    for (const page of pages) {
      for (const key of ['Annots','AA','OpenAction']) page.node.delete(PDFName.of(key));
      doc.addPage(page);
    }
  }
  const w=1684,h=1190,left=65,usable=w-2*left,canvas=makeCanvas(w,h);
  const ctx=canvas.getContext('2d',{alpha:false});
  const col=usable/r.columns.length;
  const write=(text,x,y,size,color='#1c3047',weight=500)=>{
    ctx.font=weight+' '+size+'px '+font;
    ctx.fillStyle=color;
    ctx.fillText(text,x,y);
  };
  const fill=(y,height,color)=>{ctx.fillStyle=color;ctx.fillRect(left,y,usable,height);};
  ctx.font='500 21px '+font;
  const notes=wrap(ctx,r.note||'조회 시점 기준',usable-12);
  const header=r.columns.map(v=>wrap(ctx,v,col-22));
  const hh=Math.max(...header.map(a=>a.length))*30+22;
  let page=0,y=0;
  const begin=()=>{
    page++;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
    write('청연 ENG     /     '+status(r),left,66,24,'#087771',700);
    write(range(r)+'    ·    '+r.rows.length+'행',w-510,66,23);
    write(r.title,left,126,42,'#142e51',700);
    write(source(r),left,170,22,'#49627b');
    notes.forEach((s,i)=>write(s,left,207+i*29,21,'#49627b'));
    y=203+notes.length*29;
    fill(y,hh,'#142e51');
    header.forEach((a,i)=>a.forEach((str,j)=>write(str,left+col*i+12,y+32+j*30,21,'#fff',700)));
    y+=hh;
  };
  const finish=async()=>{
    if (!valid()) throw Error('expired');
    if (page>200) throw Error('size');
    fill(1097,2,'#d0e0e7');
    write('청연 ERP    /    '+status(r),left,1142,20,'#49627b');
    write(String(page),w-120,1142,22,'#087771',700);
    const image=await doc.embedJpg(canvas.toDataURL('image/jpeg',0.92));
    doc.addPage([842,595]).drawImage(image,{x:0,y:0,width:842,height:595});
    if (page%3===0) await new Promise(resolve=>setTimeout(resolve,0));
  };
  begin();
  for (const [index,values] of r.rows.entries()) {
    ctx.font='500 21px '+font;
    const cells=values.map(v=>wrap(ctx,v,col-24));
    const count=Math.max(...cells.map(a=>a.length));
    let offset=0;
    while (offset<count) {
      if (y+Math.min(count-offset,12)*29+19>1088) {await finish();begin();}
      const lines=Math.min(count-offset,Math.floor((1088-y-19)/29));
      if (!(lines>0)) throw Error('size');
      const rh=lines*29+19;
      fill(y,rh,index%2?'#edf4f7':'#fff');
      cells.forEach((a,i)=>a.slice(offset,offset+lines).forEach((s,j)=>write(s,left+col*i+12,y+31+j*29,21)));
      y+=rh;offset+=lines;
    }
  }
  await finish();
  return doc.save();
}

// Audit in memory only. No download, file transfer, model call or ERP write.
export async function verifyFiles(report,valid,makeCanvas,prepared={}) {
  if(!valid())throw Error('expired');
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(prepared.xlsx||await excelBytes(report));
  const sheet=book.worksheets[0];
  if(!valid()||sheet?.rowCount!==report.rows.length+5||
    report.columns.some((h,i)=>sheet.getRow(5).getCell(i+1).value!==h)||
    report.rows.some((line,j)=>line.some((v,i)=>sheet.getRow(j+6).getCell(i+1).value!==safe(v))))throw Error('workbook');
  const doc=await PDFDocument.load(prepared.pdf||await pdfBytes(report,makeCanvas,valid));
  const original=report.pdf?(await PDFDocument.load(report.pdf)).getPageCount():0;
  if(!valid()||doc.getPageCount()<=original||doc.getTitle()!==report.title+' · '+status(report)||
     doc.getPages().slice(original).some(p=>!p.node.Contents()))throw Error('document');
  return doc.getPageCount();
}

const filename=(r,kind)=>'청연_'+clean(r.title).replace(/[\\/:*?"<>|]/g,'_').slice(0,90)+'_'+r.from+'_'+r.to+(r.draft?'_검토초안':'')+'.'+kind;
export async function bundleFiles(report,files){
  const zip=new JSZip();
  for(const kind of ['xlsx','pdf'])zip.file(filename(report,kind),files[kind]);
  return zip.generateAsync({type:'uint8array'});
}
export function saveBytes(bytes,r,kind) {
  const type=kind==='zip'?'application/zip':kind==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  const a=document.createElement('a');
  a.href=url;
  a.download=filename(r,kind);
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
