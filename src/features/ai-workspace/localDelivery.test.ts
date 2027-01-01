import {createRun,Delivery} from './agentDelivery';
import {Destination,saveLocal,verifyLocal} from './localDelivery';

const bytes=(data:number[],name='가상.xlsx')=>({
  name,size:data.length,slice:(start:number,end:number)=>({arrayBuffer:async()=>new Uint8Array(data.slice(start,end)).buffer})
}) as unknown as File;
const file:Delivery={name:'가상.xlsx',format:'xlsx',note:'',blob:bytes([1,2,3])};
function fixture(){
  const writer={write:jest.fn().mockResolvedValue(undefined),abort:jest.fn().mockResolvedValue(undefined),close:jest.fn().mockResolvedValue(undefined)};
  const destination:Destination={name:'저장.xlsx',createWritable:jest.fn().mockResolvedValue(writer),getFile:jest.fn().mockResolvedValue(bytes([1,2,3]))};
  return {writer,destination,choose:jest.fn().mockResolvedValue(destination),refresh:jest.fn().mockResolvedValue(undefined)};
}
test('사용자가 고른 파일의 확장자, 길이, 마지막 블록까지 모두 대조한다',async()=>{
  const run=createRun();
  await expect(verifyLocal(file,bytes([1,2,3],'사본.XLSX'),run)).resolves.toMatchObject({state:'verified'});
  for(const bad of [bytes([]),bytes([1,2,3],'파일.pdf'),bytes([1,2,4])])
    await expect(verifyLocal(file,bad,run)).resolves.toMatchObject({state:'mismatch'});
  const many=Array(256*1024).fill(1);
  await expect(verifyLocal({...file,blob:bytes([...many,0])},bytes([...many,1]),run)).resolves.toMatchObject({state:'mismatch'});
});
test('위치를 고른 뒤 최신 권한과 원본을 확인하고 쓰기 완료 후 실제 파일을 읽는다',async()=>{
  const {choose,writer,destination,refresh}=fixture();
  const saved=saveLocal(file,createRun(),refresh,choose);
  expect(choose).toHaveBeenCalledTimes(1);
  expect(refresh).not.toHaveBeenCalled();
  await expect(saved).resolves.toMatchObject({state:'verified'});
  expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(writer.write.mock.invocationCallOrder[0]);
  expect(writer.write).toHaveBeenCalledWith(file.blob);
  expect(writer.close.mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(destination.getFile).mock.invocationCallOrder[0]);
  expect(writer.abort).not.toHaveBeenCalled();
  jest.mocked(destination.getFile).mockResolvedValueOnce(bytes([3,2,1]));
  await expect(saveLocal(file,createRun(),refresh,choose)).resolves.toMatchObject({state:'mismatch'});
  jest.mocked(destination.getFile).mockRejectedValueOnce(Error('deny'));
  await expect(saveLocal(file,createRun(),refresh,choose)).resolves.toMatchObject({state:'unknown'});
});
test('선택 취소, 잘못된 확장자, 원본 변경 때 쓰기를 시작하지 않는다',async()=>{
  const {choose,destination,refresh}=fixture();
  choose.mockRejectedValueOnce({name:'AbortError'}).mockResolvedValueOnce({...destination,name:'가상.pdf'});
  await expect(saveLocal(file,createRun(),refresh,choose)).resolves.toMatchObject({state:'cancelled'});
  await expect(saveLocal(file,createRun(),refresh,choose)).resolves.toMatchObject({state:'unknown'});
  expect(refresh).not.toHaveBeenCalled();
  refresh.mockRejectedValueOnce(Error('변경됨'));
  await expect(saveLocal(file,createRun(),refresh,choose)).rejects.toThrow('변경됨');
  expect(destination.createWritable).not.toHaveBeenCalled();
});
test('쓰기 중 오류나 중단은 저장 완료로 표시하지 않는다',async()=>{
  const {writer,choose,refresh}=fixture();
  const run=createRun();
  writer.write.mockRejectedValueOnce(Error('실패')).mockImplementationOnce(async()=>run.stop());
  await expect(saveLocal(file,run,refresh,choose)).resolves.toMatchObject({state:'unknown'});
  await expect(saveLocal(file,run,refresh,choose)).rejects.toThrow('중단');
  expect(writer.abort).toHaveBeenCalledTimes(2);
  expect(writer.close).not.toHaveBeenCalled();
});
