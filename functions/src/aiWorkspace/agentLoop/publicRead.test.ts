import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {latest,publicRelease} from './publicRead';
test('공개 API는 사용자가 직접 승인한 한 주소에만 요청하고 상세 원문을 버린다',async()=>{
  let count=0;
  const get:typeof fetch=async (url,init)=>{
    assert.equal(url,latest);assert.equal(init?.redirect,'error');assert.equal(init?.credentials,'omit');
    assert.equal(init?.body,undefined);
    ++count;
    return Response.json({tag_name:'v10.0.0',html_url:'https://github.com/nodejs/node/releases/tag/v10.0.0',
      draft:false,prerelease:false,published_at:'2026-01-02T00:00:00Z',body:'untrusted'});
  };
  for(const args of [['node-release',false],['https://example.org',true]])await assert.rejects(publicRelease(args[0],args[1],get));
  assert.equal(count,0);
  assert.deepEqual(await publicRelease('node-release',true,get),{tag:'v10.0.0',published:'2026-01-02',source:latest});
  await assert.rejects(publicRelease('node-release',true,async()=>Response.json({tag_name:'untrusted'})));
});
