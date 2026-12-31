import {rawAuth} from '../../config/firebaseAuth';
import {connectFirestoreEmulator,getDoc} from 'firebase/firestore/lite';
import {readLabMenu} from './labMenu';

jest.mock('../../config/firebaseAuth',()=>({rawAuth:{
  currentUser:{uid:'cy-agent-demo-dev',email:'agent-dev@example.test'},
  app:{options:{projectId:'cy-erp-staging-9c1e4',apiKey:'localAgentTestKey'}},
  emulatorConfig:{host:'127.0.0.1',port:9099},
}}));
jest.mock('firebase/firestore/lite',()=>({
  getFirestore:()=>({}),connectFirestoreEmulator:jest.fn(),
  doc:(_:unknown,col:string,key:string)=>col+'/'+key,getDoc:jest.fn(),
}));
const uid='cy-agent-demo-dev';
const auth=rawAuth as unknown as {currentUser:{uid:string};emulatorConfig:{host:string}};
const read=jest.mocked(getDoc);
test('다른 직책과 호스트에서는 추가 조회하지 않음',async()=>{
  await expect(readLabMenu('cy-agent-demo-leader')).resolves.toBeUndefined();
  auth.emulatorConfig.host='other.test';
  await expect(readLabMenu(uid)).resolves.toBeUndefined();
  auth.emulatorConfig.host='127.0.0.1';
  expect(read).not.toHaveBeenCalled();
});
test('로컬 DEV의 메뉴 문서만 읽고 원본이 없으면 사용할 값이 없음',async()=>{
  const rows=[{id:'dev',name:'개발'}];
  read.mockResolvedValueOnce({data:()=>({admin:{positionConfig:rows}})} as any);
  expect(await readLabMenu(uid)).toEqual(rows);
  expect(connectFirestoreEmulator).toHaveBeenCalledWith({},'127.0.0.1',8080);
  expect(read).toHaveBeenCalledWith('settings/menus_v12');
  read.mockResolvedValueOnce({data:()=>undefined} as any);
  expect(await readLabMenu(uid)).toBeUndefined();
});
test('메뉴 응답 중 계정 전환 시 이전 권한 폐기',async()=>{
  read.mockImplementationOnce(async()=>{
    auth.currentUser.uid='changed';
    return {data:()=>({admin:{positionConfig:[{id:'dev'}]}})} as any;
  });
  expect(await readLabMenu(uid)).toBeUndefined();
  auth.currentUser.uid=uid;
});
