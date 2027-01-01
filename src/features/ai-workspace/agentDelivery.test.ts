import type {AiResult} from './contract';
import type {WorkspaceClient} from './service';
import {createRun,prepareAnalysisDelivery,wantsDownload} from './agentDelivery';

test('저장 요청과 파일 준비·조회·취소를 구분한다',()=>{
  expect(wantsDownload('엑셀 저장하고,','엑셀 저장하고, 할 일도 알려줘')).toBe(true);
  expect(wantsDownload('엑셀 저장하고','엑셀 저장하고 싶지 않아, 할 일만 보여줘')).toBe(false);
  expect(wantsDownload('엑셀 저장해줘','엑셀 저장해줘, 다운로드는 하지 마')).toBe(false);
  for(const question of ['엑셀로 저장해 줘','전달 자료 다운로드','PDF 저장 부탁해요'])expect(wantsDownload(question)).toBe(true);
  for(const question of ['저장한 분석 찾아줘','엑셀 준비만','그중 1팀만','저장하지 마','저장해 줄 수 있어?','다운로드 방법'])expect(wantsDownload(question)).toBe(false);
});

test('호출 횟수와 전체 제한 시간이 지나면 후속 작업을 호출하지 않는다',async()=>{
  const limited=createRun(1000,1);
  const action=jest.fn().mockResolvedValue('ok');
  await expect(limited.step(action)).resolves.toBe('ok');
  await expect(limited.step(action)).rejects.toThrow(/단계/);
  expect(action).toHaveBeenCalledTimes(1);
  jest.useFakeTimers();
  try{
    const slow=createRun(2000);
    const pending=slow.step(()=>new Promise(()=>{}));
    jest.advanceTimersByTime(2001);
    await expect(pending).rejects.toThrow(/시간/);
    await expect(slow.step(action)).rejects.toThrow(/중단/);
    expect(action).toHaveBeenCalledTimes(1);
  }finally{jest.useRealTimers();}
});
test('부분 결과 또는 다른 결과의 파일을 전달하지 않는다',async()=>{
  const exportFile=jest.fn();
  const client={exportFile} as unknown as WorkspaceClient;
  const result={id:'current',completeness:'complete',plan:{operation:'search'}} as AiResult;
  await expect(prepareAnalysisDelivery(client,{...result,completeness:'partial'},'pdf',createRun())).rejects.toThrow(/일부/);
  expect(exportFile).not.toHaveBeenCalled();
  const file={fileName:'analysis.pdf',base64:'JVBERi0x',contentType:'application/pdf'};
  exportFile.mockResolvedValueOnce({...file,verifiedId:'another'}).mockResolvedValueOnce({...file,verifiedId:'current'});
  await expect(prepareAnalysisDelivery(client,result,'pdf',createRun())).rejects.toThrow(/대조/);
  await expect(prepareAnalysisDelivery(client,result,'pdf',createRun())).resolves.toMatchObject({name:'analysis.pdf'});
  expect(exportFile).toHaveBeenLastCalledWith('current','pdf',true);
});
