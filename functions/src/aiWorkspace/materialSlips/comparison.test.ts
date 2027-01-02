import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {catalog,ordered,ticket} from './samples';
import {reconcile,selectRows,unreadable} from './comparison';

const sheet=ticket('9101','mixed');
const inbound={id:'a',materialId:'m9-base',orderNumber:sheet.order,invoiceNumber:'IN-9000',quantity:4,unit:'EA'};
test('두 품목만 66,000원, 초과·단위·규격·미주문 분리',()=>{
  const rows=reconcile(sheet,catalog,ordered,[inbound,{...inbound,id:'b',orderNumber:'PO-4'}]);
  assert.deepEqual(rows.slice(0,2).map(r=>r.issue),['','']);
  assert.equal(rows[2].remaining,4);
  assert.match(rows[2].issue,/초과/);
  assert.match(rows[3].issue,/단위/);
  assert.match(rows[4].issue,/규격/);
  assert.match(rows[5].issue,/주문서/);
  assert.equal(selectRows(sheet,rows,[1,2])!.amount,66000);
  assert.equal(selectRows(sheet,rows,[2])!.amount,36000);
  for(const lines of [[],[2,2],[1,4],[7],[0],['1'],null,{}])assert.equal(selectRows(sheet,rows,lines),null);
});
test('전표와 무관한 판독 결과·행 순서·모델의 숫자 오류를 승인 대상에서 제외',()=>{
  assert.equal(unreadable(sheet,{...sheet,order:'PO-9102'}),null);
  assert.equal(unreadable(sheet,{...sheet,rows:[]}),null);
  const altered=unreadable(sheet,{...sheet,rows:sheet.rows.map(r=>r.line===2?{...r,quantity:15}:r)})!;
  assert.deepEqual(altered,[2]);
  assert.match(reconcile(sheet,catalog,ordered,[],altered)[1].issue,/판독/);
  assert.deepEqual(unreadable(sheet,sheet),[]);
});
test('중복 전표, 주문 미연결, 잘못된 수량, 단가와 중복 마스터는 보류',()=>{
  const item={...inbound,materialId:catalog[0].id};
  for(const extra of [{invoiceNumber:sheet.invoice},{orderNumber:''},{quantity:-5},{quantity:0},{quantity:27},{unit:'BOX'}]){
    assert(reconcile(sheet,catalog,ordered,[{...item,...extra}])[0].issue);
  }
  assert.match(reconcile(sheet,[...catalog,catalog[0]],ordered,[])[0].issue,/여러/);
  assert.match(reconcile(sheet,catalog,ordered.map(o=>({...o,unitPrice:0})),[])[0].issue,/단가/);
  assert(reconcile({...sheet,rows:[sheet.rows[0],{...sheet.rows[0],line:2}]},catalog,ordered,[]).every(r=>r.issue));
  for(const q of [0,-1,0.1,1e15])assert(reconcile({...sheet,rows:[{...sheet.rows[0],quantity:q}]},catalog,ordered,[])[0].issue);
});
