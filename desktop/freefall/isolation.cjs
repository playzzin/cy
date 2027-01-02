// Exercise the installed host over loopback. This test does not issue any model calls.
const assert=require('node:assert/strict');
const http=require('node:http');
const url='http://127.0.0.2:3000';
function call(path,body,headers={}){
  return new Promise((resolve,reject)=>{
    const req=http.request(url+path,{
      method:body?'POST':'GET',
      headers:{Origin:url,'Content-Type':'application/json',...headers},timeout:36000
    },res=>{
      let data='';
      res.setEncoding('utf8');
      res.on('data',chunk=>{data+=chunk;});
      res.on('end',()=>resolve({code:res.statusCode,data,headers:res.headers}));
    });
    req.on('timeout',()=>req.destroy(Error('Local host timed out')));
    req.on('error',reject);
    req.end(body?JSON.stringify(body):undefined);
  });
}
async function test(){
  const root=await call('/reports/ai-workspace');
  assert.equal(root.code,200);
  assert.match(root.headers['content-security-policy'],/frame-ancestors 'none'/);
  assert.equal((await call('/api/start',{}, {Origin:'https://example.org'})).code,403);
  assert.equal((await call('/api/start',{}, {Host:'example.org'})).code,403);
  for (const file of ['/api/state','/launch.cjs','/server.py','/.env','/ledger.html']){
    assert.equal((await call(file)).code,404);
  }
  const entry=await call('/api/start',{});
  assert.equal(entry.code,200);
  const {session,runs,messages,frame}=JSON.parse(entry.data);
  assert.ok(session && frame && !messages.length);
  const auth={session,runs};
  try{
    assert.equal((await call('/api/state',{session:'unknown'})).code,410);
    assert.equal((await call('/api/ask',{...auth,runs:runs-1,question:'임의 요청'})).code,409);
    for(const question of ['https://example.org','test@example.org','인증 번호 1234','1234567899']){
      assert.equal((await call('/api/ask',{...auth,question})).code,400);
    }
    assert.equal((await call('/api/file',auth)).code,409);
    assert.equal((await call('/api/approve',{...auth,key:'unknown'})).code,409);
    assert.equal(JSON.parse((await call('/api/state',auth)).data).runs,0);
  } finally {
    await call('/api/close',auth);
  }
  assert.equal((await call('/api/state',auth)).code,410);
  console.log('PASS loopback host, origin, static allowlist, private input, expired sessions, stale files and approvals');
}
test().catch(e=>{console.error(e.message);process.exitCode=1;});
