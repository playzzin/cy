// The document never becomes part of a prompt. Read only the mounted ERP content,
// on explicit request, and return aggregate values and local scroll targets.
export type InspectionMode='overview'|'table'|'required'|'find'|'blocked';
export type Inspection={title:string;description:string;items:string[];targets:{label:string;element:HTMLElement}[]};
export function inspectionMode(command:string):InspectionMode|undefined{
  const q=command.normalize('NFKC').replace(/\s+/g,'');
  if(!/^(?:현재화면|이화면|화면에보이는|화면의|지금보이는|이표|보이는표|화면표|필수입력|작성중인화면)/.test(q))return;
  if(/승인|전송|발송|수정|변경|등록|삭제|저장|엑셀|출력|다운로드|제출해|클릭|체크해제/.test(q))return 'blocked';
  if(/필수|입력누락|미입력|빈칸/.test(q))return 'required';
  if(/찾아|찾기|위치/.test(q)&&/[“"‘']/.test(q))return 'find';
  if(/표|합계|금액|총액|수량|공수|몇건|상태별/.test(q))return 'table';
  if(/점검|검사|요약|정리|구성|분석|어때/.test(q))return 'overview';
  // Explicit screen commands should not leak raw screen text to a remote planner.
  return 'blocked';
}
const description='현재 화면에 표시된 범위만 확인했습니다. 다른 페이지와 숨은 행은 포함하지 않습니다.';
const skip='[hidden],[aria-hidden="true"],[data-agent-ignore],script,style,template,dialog:not([open]),[inert]';
function visible(el:HTMLElement){
  if(el.closest(skip))return false;
  if(el.getClientRects().length===0)return false;
  const style=window.getComputedStyle(el);
  return style.visibility!=='hidden'&&style.display!=='none'&&style.opacity!=='0';
}
const cellText=(el:HTMLElement)=>(el.innerText??el.textContent??'').trim();
const numberText=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:3});
function unitOf(header:string){
  const key=header.replace(/\s+/g,'').replace(/\(원\)$/,'');
  if(/^(?:금액|총액|총금액|공급가액|공급가|세액|부가세|총공제|공제액|공제계|사용액|노무비|노임총액|경비|입금액|지급액|청구액|청구금액|지급금액|입고금액|출고금액|매출액|매입액|인건비|인건비총액|미수금|실지급액)$/.test(key))return {name:key,unit:'원'};
  if(key==='합계')return {name:key,unit:header.includes('원')?'원':''};
  if(/^(?:공수|총공수|출역공수)$/.test(key))return {name:key,unit:'공수'};
  if(/^(?:수량|입고량|출고량|재고량|입고수량|출고수량)$/.test(key))return {name:key,unit:''};
  return;
}
function decimal(value:string,unit:string){
  const str=unit&&value.endsWith(unit)?value.slice(0,-unit.length).trim():value;
  if(!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,3})?$/.test(str))return;
  const n=Number(str.replace(/,/g,''));
  if(unit==='원'&&!Number.isSafeInteger(n))return;
  const [integer,fraction='']=str.replace(/,/g,'').split('.');
  const scaled=Number(integer+fraction.padEnd(3,'0'));
  return Number.isSafeInteger(scaled)?scaled:undefined;
}
function inspectTable(table:HTMLTableElement,index:number){
  const rows=Array.from(table.rows).filter(r=>r.closest('table')===table&&visible(r));
  const body=rows.filter(r=>r.parentElement?.tagName!=='THEAD'&&r.parentElement?.tagName!=='TFOOT'&&
    Array.from(r.cells).some(c=>c.tagName==='TD'));
  const heading='표 '+(index+1)+' · 표시 행 '+body.length+'개';
  if(body.length===1&&body[0].cells.length===1&&body[0].cells[0].colSpan>1&&
     /(?:없습니다|없어요|없음|조회해|선택해|불러오는|로딩)/.test(cellText(body[0])))return '표 '+(index+1)+' · 데이터 행 없음 또는 조회 대기';
  const header=rows.filter(r=>r.parentElement?.tagName==='THEAD'||!Array.from(r.cells).some(c=>c.tagName==='TD'));
  if(!body.length||!header.length)return heading+' · '+(!body.length?'데이터 행 없음':'열 제목 확인 필요');
  if(body.length>1000||table.querySelector('table')||header.length!==1||table.closest('.handsontable,.ag-root,[aria-rowcount]')||
    table.querySelector('[rowspan]:not([rowspan="1"]),[colspan]:not([colspan="1"])'))return heading+' · 병합·가상 표 또는 대량 자료로 합계 보류';
  const cells=Array.from(header[0].cells);
  if(cells.length>80||body.some(r=>r.cells.length!==cells.length))return heading+' · 열 구성 확인 필요';
  const details=body.filter(r=>!Array.from(r.cells).slice(0,3).some(c=>/^(?:소계|합계|총계|누계|합산|총합계|총합|전체합계)(?:$|\()/.test(cellText(c).replace(/\s/g,''))));
  const fields:string[]=[];
  cells.forEach((head,i)=>{
    if(!visible(head))return;
    if(/^(?:처리|진행|결재|승인|근무|지급|신청)?상태$/.test(cellText(head).replace(/\s+/g,''))){
      const counts=new Map<string,number>();
      for(const row of details){
        const cell=row.cells[i];
        const label=visible(cell)?cellText(cell).replace(/\s/g,''):'';
        // Never echo unrecognized free text, even when a screen presents it as a status.
        const key=/^(?:승인대기|대기|보류|확정|미확정|승인|반려|검토중|진행|진행중|완료|처리중|확인필요|요청|접수|신청|미납|완납|미신고|신고|정상|마감|재직|퇴사|취소|미지급|지급완료|처리완료)$/.test(label)?label:'기타';
        counts.set(key,(counts.get(key)||0)+1);
      }
      counts.forEach((count,key)=>fields.push(key+' '+count+'건'));
      return;
    }
    const col=unitOf(cellText(head));
    if(!col)return;
    let sum=0;
    for(const row of details){
      const cell=row.cells[i];
      const val=visible(cell)&&!cell.querySelector('input,textarea,select,[contenteditable]')?decimal(cellText(cell),col.unit):undefined;
      if(val===undefined||!Number.isSafeInteger(sum+val)){
        fields.push(col.name+' 합계 보류');return;
      }
      sum+=val;
    }
    if(details.length)fields.push(col.name+' '+numberText(sum/1000)+col.unit);
  });
  return [heading,...(details.length<body.length?['합계 행 '+(body.length-details.length)+'개 제외']:[]),
    ...(fields.length?fields:['합산 가능한 금액·공수·수량 열 없음'])].join(' · ');
}
export function inspectScreen(root:HTMLElement,mode:InspectionMode,command:string):Inspection{
  const items:string[]=[],targets:Inspection['targets']=[];
  const result=(title:string,note=description)=>({title,description:note,items,targets});
  if(mode==='blocked')return result('화면 점검은 읽기 전용입니다','표 집계, 필수 입력 점검, 화면 내 위치 찾기를 요청할 수 있습니다. 원장 변경은 업무별 검토 절차를 이용해 주세요.');
  if(mode==='find'){
    const needle=command.match(/[“"‘']([^”"’']{1,48})[”"’']/)?.[1]?.trim().toLowerCase();
    if(!needle)return result('찾을 단어를 따옴표로 감싸 주세요','예시 · 이 화면에서 “조회” 찾아줘');
    const matches=Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,label,legend,button,a,th,[role="tab"],summary'))
      .filter(e=>visible(e)&&cellText(e).toLowerCase().includes(needle));
    matches.slice(0,8).forEach((element,i)=>targets.push({label:'일치 항목 '+(i+1)+' 위치',element}));
    return result('제목·버튼·입력 항목에서 '+matches.length+'곳 일치','앞에서부터 최대 8곳의 위치를 안내합니다. 버튼을 대신 누르지 않습니다.');
  }
  if(mode!=='table'){
    const required=Array.from(root.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(
      'input[required],textarea[required],select[required]')).filter(el=>visible(el)&&el.willValidate&&
      !['password','hidden','file'].includes(el.type));
    const missing=required.filter(el=>el.validity.valueMissing);
    items.push('필수 입력 '+required.length+'칸 · 누락 '+missing.length+'칸');
    missing.slice(0,8).forEach((element,i)=>targets.push({label:'누락 '+(i+1)+' 위치',element}));
    if(mode==='required')return result('필수 입력 점검','화면에서 필수로 지정된 입력칸을 확인했습니다. 저장 시 업무별 검사 결과가 다를 수 있습니다.');
  }
  const tables=Array.from(root.querySelectorAll<HTMLTableElement>('table')).filter(t=>visible(t)&&!t.parentElement?.closest('table'));
  const tableLimit=24;
  tables.slice(0,tableLimit).forEach((table,i)=>{
    items.push(inspectTable(table,i));
    targets.push({label:'표 '+(i+1)+' 위치',element:table});
  });
  if(tables.length>tableLimit)items.push('표가 많아 앞에서부터 '+tableLimit+'개만 검사했습니다.');
  const grids=Array.from(root.querySelectorAll<HTMLElement>('[role="grid"]:not(table),[role="treegrid"]:not(table)')).filter(visible);
  if(grids.length)items.push('가상 그리드 '+grids.length+'개 · 전체 행이 표시되지 않아 합계 보류');
  if(!tables.length&&!grids.length)items.push('표시된 표가 없습니다. 원본을 조회한 다음 다시 점검해 주세요.');
  if(mode==='overview'){
    const headings=Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,[role="heading"]')).filter(visible);
    items.unshift('화면 구역 '+headings.length+'개 · 표 '+tables.length+'개');
    headings.slice(0,4).forEach((element,i)=>targets.push({label:'구역 '+(i+1)+' 위치',element}));
  }
  return result(mode==='table'?'표시된 표 집계':'현재 화면 점검',description+' 편집 중이거나 숫자가 아닌 값이 섞인 열은 합산하지 않습니다.');
}
