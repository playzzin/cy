import type {MenuPick} from './menuCommands';
import {checkVisible,personal} from './menuCommands';
import {hubRequest} from './workHubModel';

export type MenuRow={id:string;version:string;title:string;priority:string;detail:string;status:string;editable:boolean};
export type MenuSheet=MenuPick&{rows:MenuRow[];proof:string};
export type MenuDraft={id:string;version:string;title:string;date:string;priority:string};
export type MenuPreview={ticket:string;before:MenuRow|null;after:{title:string;priority:string;dueDate?:string}};
export function formDraft(todo:boolean,row?:MenuRow):MenuDraft{
  return {id:row?.id||'',version:row?.version||'',title:row?.title||'',date:todo?row?.detail||'':'',
    priority:row?.priority||(todo?'보통':'medium')};
}
export const priorityText=(label:string)=>({low:'낮음',high:'높음',medium:'보통'} as Record<string,string>)[label]||label;
export const sheetName=(path:string)=>path==='/todo'?'내가 요청한 할 일':path==='/memos'?'내 비공개 메모':
  path==='/manpower/team-management'||path==='/manpower/refine-teams'?'팀 목록':
  path==='/database/company-db'||path==='/manpower/refine-companies'?'회사 목록':
  path==='/site/management/closed'?'마감 현장 목록':
  path==='/site/management'||path==='/manpower/refine-sites'?'현장 목록':'작업자 목록';
export async function readSheet(pick:MenuPick){
  checkVisible(pick);
  const data=await hubRequest<MenuSheet>('menuRows',pick);
  checkVisible(pick);
  if(data.path!==pick.path||data.mode!==pick.mode||!data.proof||!Array.isArray(data.rows)||
    new Set(data.rows.map(r=>r.id)).size!==data.rows.length)throw new Error('조회 범위가 일치하지 않습니다.');
  return data;
}
export function matchSheet(original:MenuSheet,current:MenuSheet){
  if(original.proof!==current.proof||current.path!==original.path||current.mode!==original.mode||
    current.rows.length!==original.rows.length||current.rows.some((r,i)=>r.id!==original.rows[i].id||r.version!==original.rows[i].version))
    throw new Error('조회 후 원본이 바뀌었습니다. 최신 목록을 다시 확인해 주세요.');
}
export function sheetTable(data:MenuSheet){
  const own=personal(data.path);
  return [own?['제목','상태',data.path==='/todo'?'마감일':'체크 현황','우선순위']:['이름','상태','소속·구분'],
    ...data.rows.map(r=>[r.title,r.status,r.detail,...(own?[priorityText(r.priority)]:[])])];
}
export async function menuWorkbook(data:MenuSheet){
  const ExcelJS=await import('exceljs');
  if(!data.rows.length||data.mode!=='output')throw new Error('출력할 목록이 없습니다.');
  const matrix=sheetTable(data);
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet(sheetName(data.path),{views:[{state:'frozen',ySplit:1}]});
  sheet.addRows(matrix);
  sheet.columns.forEach((col,i)=>{col.width=[42,16,28,15][i];});
  sheet.eachRow((row,i)=>{
    row.height=i===1?26:32;
    row.eachCell(cell=>{
      cell.numFmt='@';cell.alignment={vertical:'middle',wrapText:true};
      cell.font={name:'맑은 고딕',bold:i===1,size:11,color:{argb:i===1?'FFFFFFFF':'FF172E44'}};
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:i===1?'FF105459':i%2?'FFF0F6FA':'FFFFFFFF'}};
    });
  });
  const bytes=await workbook.xlsx.writeBuffer();
  const copy=await new ExcelJS.Workbook().xlsx.load(bytes);
  const original=copy.worksheets[0];
  if(copy.worksheets.length!==1||original.rowCount!==matrix.length||original.columnCount!==matrix[0].length||
    matrix.some((r,i)=>r.some((cell,j)=>original.getCell(i+1,j+1).text!==cell||original.getCell(i+1,j+1).formula)))
    throw new Error('엑셀과 표시된 원본 목록이 다릅니다.');
  return new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
