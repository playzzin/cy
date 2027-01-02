import PDFDocument = require('pdfkit');
import ExcelJS = require('exceljs');
import {readFileSync} from 'node:fs';
import {PDFDocument as Parser} from 'pdf-lib';
import {person} from './catalog';
import {Report,Cell,check} from './table';

const display=(v:Cell)=>typeof v==='number'?v.toLocaleString('ko-KR'):v;
const scopeLine=(data:Report)=>[...(data.criteria?[data.criteria]:[data.scope.month,data.scope.team,data.scope.site]),data.rows.length+'건'].filter(Boolean).join('  /  ');
const navy='#152f46',green='#006d65',pale='#e1f4ef';
const asTable=(data:Report)=>[data.columns.map(c=>c.label),...data.rows.map(r=>r.cells),data.totals];
export function reportSheets(data:Report){
  const sheets:[string,Cell[][]][]=[['조회 결과',asTable(data)],['조회 기준',[
    ['구분','내용'],['자료','가상 자료 / 제출 불가'],['메뉴',data.title],['조회',scopeLine(data)],['기준일',data.day],['원본',data.path],['설명',data.note]
  ]]];
  const parts=data.rows.flatMap(r=>r.parts?.map(line=>[r.cells[1],...line])||[]);
  if(parts.length)sheets.splice(1,0,['품목',[['문서 번호','품명','단위','수량','단가','금액'],...parts]]);
  return sheets;
}
export async function buildSheets(sheets:[string,Cell[][]][]){
  const book=new ExcelJS.Workbook();
  for(const [title,rows] of sheets){
    const sheet=book.addWorksheet(title,{views:[{state:'frozen',ySplit:1}],pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:1'}});
    sheet.addRows(rows);
    sheet.columns.forEach((c,i)=>{c.width=Math.max(15,Math.min(62,Math.max(...rows.map(r=>display(r[i]).length*1.9))+6));});
    sheet.eachRow((row,i)=>{
      const header=i===1,last=title==='조회 결과'&&i===rows.length;
      row.height=header?29:Math.max(...rows[i-1].map((v,k)=>Math.ceil((display(v).length*2+3)/sheet.getColumn(k+1).width!)))*21+6;
      row.eachCell(cell=>{
        cell.font={name:'맑은 고딕',bold:header||last,color:{argb:header?'FFFFFFFF':'FF143345'}};
        cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:header?'FF123047':last?'FFDBF4EC':i%2?'FFF3F8FA':'FFFFFFFF'}};
        cell.alignment={vertical:'middle',wrapText:true,indent:1};
        cell.numFmt=typeof cell.value==='number'?(Number.isInteger(cell.value)?'#,##0':'#,##0.000'):'@';
      });
    });
  }
  const bytes=Buffer.from(await book.xlsx.writeBuffer());
  const copy=new ExcelJS.Workbook();
  await copy.xlsx.load(bytes as any);
  for(const [name,rows] of sheets){
    const sheet=copy.getWorksheet(name);
    check(sheet&&sheet.rowCount===rows.length&&rows.every((r,i)=>r.every((v,j)=>{
      const cell=sheet.getCell(i+1,j+1);
      return cell.value===v&&!cell.formula;
    })),'엑셀의 값을 재확인할 수 없습니다.');
  }
  return bytes;
}

async function pdf(data:Report,choice:string,purpose:string){
  const certificate=person(data.key);
  const doc=new PDFDocument({size:'A4',layout:certificate?'portrait':'landscape',margin:0,info:{Title:'가상 '+data.title,Author:'CY LAB'}});
  doc.registerFont('kr',readFileSync(require.resolve('@fontsource/noto-sans-kr/files/noto-sans-kr-korean-400-normal.woff')));
  doc.font('kr');
  const chunks:Buffer[]=[];
  const complete=new Promise<Buffer>((resolve,reject)=>{
    doc.on('data',v=>chunks.push(v));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
  });
  let pages=0;
  const draw=(v:string,x:number,y:number,size:number,ink=navy,width=400,align:'left'|'center'|'right'='left')=>{
    doc.fontSize(size).fillColor(ink).text(v,x,y,{width,align,lineGap:1});
  };
  const frame=()=>{
    if(pages++)doc.addPage();
    const {width,height}=doc.page;
    doc.rect(35,29,width-70,3).fill(green);
    draw('CY    /    청연 ERP',35,42,10,green);
    draw('가상 자료    /    제출 불가',width-275,42,10,green,240,'right');
    draw('검증용 문서    /    '+data.day,35,height-38,9,'#516b7b');
    draw(String(pages),width-136,height-38,9,'#516b7b',100,'right');
  };
  if(certificate){
    const worker=data.rows.find(r=>r.id===choice);
    check(worker,'증명서 대상자를 다시 선택하세요.');
    const [name,team,from,to]=worker.cells.map(display);
    frame();
    const width=doc.page.width;
    const center=(v:string,y:number,size:number,color=navy)=>draw(v,40,y,size,color,width-80,'center');
    center(data.title.split('').join('  '),100,26);
    center('실습용     ·     공식 발급 및 제출 효력 없음',157,12,green);
    const entries=[['성명',name],['소속팀',team],['재직 기간',from+'  ~  '+to],['발급 용도',purpose],['확인 기준일',data.day]];
    entries.forEach(([label,value],i)=>{
      const y=235+i*53;
      check(doc.fontSize(13).widthOfString(value)<311,'이름이 길어 원본 증명서에서 확인이 필요합니다.');
      doc.rect(55,y,130,52).fill('#f0f6f8');doc.rect(55,y-1,width-110,0.8).fill('#cedde4');
      draw(label,73,y+15,12,green,109);draw(value,205,y+14,13,navy,315);
    });
    doc.rect(55,499,width-110,1).fill('#cedde4');
    center(data.key==='working'?'위 가상 작업자가 현재 재직 중임을 확인합니다.':'위 가상 작업자가 표시된 날짜에 해촉되었음을 확인합니다.',558,13);
    center(data.day,628,13);center(data.issuer+'   /   가상 실습',676,17);
    center('개인 식별번호와 직인은 포함하지 않습니다.',723,10,'#516b7b');
  }else{
    const matrix=asTable(data),width=doc.page.width-70;
    const weights=data.columns.map((c,i)=>Math.max(56,Math.min(175,
      Math.max(...matrix.map(row=>doc.fontSize(10).widthOfString(display(row[i]))))+19)));
    const widths=weights.map(n=>width*n/weights.reduce((a,b)=>a+b,0));
    let y=0;
    const row=(values:Cell[],head=false,total=false)=>{
      const h=Math.max(28,Math.max(...values.map((v,i)=>doc.fontSize(10).heightOfString(display(v)||' ',{width:widths[i]-12,lineGap:1})))+12);
      check(h<335,'긴 항목은 엑셀로 확인하세요.');
      if(!head&&y+h>doc.page.height-56)header();
      doc.rect(35,y,width,h).fill(head?navy:total?pale:'#f6f9fb');
      let x=35;
      values.forEach((v,i)=>{
        draw(display(v),x+6,y+5,10,head?'#ffffff':navy,widths[i]-12,typeof v==='number'?'right':'left');
        x+=widths[i];
      });
      y+=h+1;
    };
    const header=()=>{
      frame();draw(data.title,35,71,19);draw(scopeLine(data),doc.page.width-395,77,11,green,360,'right');
      draw(data.note,35,105,9,'#486174',width);y=133;row(matrix[0],true);
    };
    header();
    matrix.slice(1).forEach((r,i)=>row(r,false,i===matrix.length-2));
  }
  doc.end();
  const bytes=await complete;
  const checkPdf=await Parser.load(bytes);
  check(checkPdf.getPageCount()===pages&&checkPdf.getTitle()==='가상 '+data.title,'PDF 페이지를 재확인하지 못했습니다.');
  return bytes;
}
export async function generateFile(data:Report,format:string,choice:string,purpose:string){
  const bytes=await (format==='xlsx'?buildSheets(reportSheets(data)):pdf(data,choice,purpose));
  check(bytes.length>0&&bytes.length<=5*1024*1024,'문서가 너무 큽니다. 조회 조건을 좁혀 주세요.');
  return bytes;
}
