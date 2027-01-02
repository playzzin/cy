import {workbookCommand,unsupportedBook} from './dailyWorkbook';
import type {Report,Filter,FileKind} from './reportModel';
import {inquiryRequest} from './inquiry';

export type Outcome='ok'|'empty'|'skip'|'tie'|'match'|'different';
export type Node={tool:string;title:string};
export type Step=Node&{summary:string;state:Outcome;count:number};
export type Handoff={proof:string;items:{page:'todo'|'memo';path:string;title:string;detail:string}[]};
export type PlanRun={
  id:string;turn:number;model:string;done:boolean;scope:Filter;when:'match'|'different'|'always';download:boolean;
  paths:string[];plan:Node[];results:Step[];reports:Report[];files:FileKind[];joined?:Report;handoff?:Handoff;criteria?:string;selectionCount?:number;
};

// Delegate to the conversation handlers that own the statement template and
// the unit-price ledger. The generic menu tables cannot replace these outputs.
export function conversationTask(value:string){
  const q=value.normalize('NFKC').replace(/\s/g,'').toLowerCase();
  if(workbookCommand(value)||unsupportedBook(value))return 'workbook';
  if(inquiryRequest(value))return 'inquiry';
  if(/영수증|신분증/.test(q))return 'intake';
  if(/노무내역서|노무비내역서/.test(q))return 'statement';
  if(/(?:공수|출역|출력일보|일보|현장별|팀별|소속팀)/.test(q)&&
    /산출액|노무비|소속팀|단가|금액/.test(q)&&
    !/숙소|차량|카드|경비|청구|정산|자재|지원|입출고/.test(q))return 'dailyAmounts';
  return undefined;
}
