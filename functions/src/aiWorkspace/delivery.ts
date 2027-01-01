import {isDeepStrictEqual} from 'node:util';
import type {AiResult} from './contract';
import {WorkspaceError} from './domain';

export function requireCompleteReport(result:AiResult){
  if(result.completeness!=='complete')
    throw new WorkspaceError('failed-precondition','일부 원본이 제외됐습니다. 제외 사유를 확인한 뒤 다시 조회해 주세요.');
  const count=result.evidence?.rows.length??result.missingBilling?.teams.length??result.reconciliation?.rows.length
    ??result.settlement?.rows.length??(result.plan.operation==='search'?result.records.length:result.rows.length);
  if(!count)throw new WorkspaceError('failed-precondition','선택한 범위에 자료가 없어 파일을 만들지 않았습니다.');
}

// Ignore only volatile execution metadata and the conversational description of a repeated export.
// All selected rows, line items, totals, comparison periods, warnings and report options must still match.
export function compareFreshResult(saved:AiResult,fresh?:AiResult){
  if(!fresh)throw new WorkspaceError('failed-precondition','집계 기준이 달라졌습니다. 다시 조회해 주세요.');
  requireCompleteReport(saved);
  requireCompleteReport(fresh);
  const data=({id,createdAt,expiresAt,summary,...values}:AiResult)=>JSON.parse(JSON.stringify(values));
  if(!isDeepStrictEqual(data(saved),data(fresh)))
    throw new WorkspaceError('failed-precondition','파일을 만드는 동안 원본이 바뀌었습니다. 다시 조회해 주세요.');
}
