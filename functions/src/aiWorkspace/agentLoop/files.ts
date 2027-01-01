import {PDFDocument} from 'pdf-lib';
import {buildSheets,generateFile,reportSheets} from '../menuReports/formats';
import {person} from '../menuReports/catalog';
import {Report,check,Cell} from '../menuReports/table';
import type {Result} from './execute';
import {isDraft,isFile} from './plan';

export async function combine(results:Result[],format:'xlsx'|'pdf'){
  const reports=[...results.flatMap(r=>r.joined?[r.joined]:[]),...results.flatMap(r=>r.report?[r.report]:[])];
  check(reports.length>0&&reports.length<=6&&reports.every(r=>!person(r.key)&&r.rows.length>0));
  const detail=results.filter(r=>!isFile(r.tool)&&!isDraft(r.tool)&&r.tool!=='review');
  const summary:Report={...reports[0],key:'daily',path:'/reports/ai-workspace',title:'업무 결과',
    note:'가상 실습 자료입니다. 각 원본의 상세 조건과 합계는 이어지는 자료에서 확인하세요.',
    columns:[{label:'업무'},{label:'확인 결과'}],rows:detail.map(r=>({id:r.tool,cells:[r.title,r.summary]})),
    totals:['자료 수',reports.length]};
  if(format==='xlsx'){
    const sheets:[string,Cell[][]][]=[['실행 요약',[['가상 자료 · 제출 불가',summary.day],...summary.rows.map(r=>r.cells)]]];
    for(const [index,r] of reports.entries()){
      const label=(index+1)+' '+r.title;
      for(const [name,values] of reportSheets(r))sheets.push([name==='조회 결과'?label:label+' '+name,values]);
    }
    return buildSheets(sheets);
  }
  const output=await PDFDocument.create();
  let count=0;
  for(const r of [summary,...reports]){
    const source=await PDFDocument.load(await generateFile(r,'pdf','',''));
    const pages=await output.copyPages(source,source.getPageIndices());
    count+=pages.length;
    for(const page of pages)output.addPage(page);
  }
  const bytes=Buffer.from(await output.save());
  check((await PDFDocument.load(bytes)).getPageCount()===count);
  return bytes;
}
