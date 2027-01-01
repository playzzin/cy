import {explainFailure,Receipt,retryRead,settleDelay,settleWrite} from './recovery';

const failure=(code:string)=>Object.assign(new Error(code),{code:'functions/'+code});
const saved:Receipt={state:'saved',record:'task-one',canUndo:true};
const makeJob=()=>({
  send:jest.fn().mockResolvedValue({record:saved.record,verified:true}),
  inspect:jest.fn().mockResolvedValue(saved),
  check:jest.fn(),notice:jest.fn()
});
beforeEach(()=>{
  jest.spyOn(window,'setTimeout').mockImplementation(((resolve:()=>void)=>{resolve();return 0;}) as typeof window.setTimeout);
});
afterEach(()=>jest.restoreAllMocks());

test('전송 응답 유실 시 승인 내역과 원본을 두 번 읽고 추가로 쓰지 않는다',async()=>{
  const job=makeJob();
  job.send.mockRejectedValueOnce(failure('deadline-exceeded'));
  await expect(settleWrite(job)).resolves.toMatchObject({recovered:true,record:saved.record,canUndo:true});
  expect(job.send).toHaveBeenCalledTimes(1);
  expect(job.inspect).toHaveBeenCalledTimes(2);
  expect(window.setTimeout).toHaveBeenCalledWith(expect.any(Function),settleDelay);
});
test('미저장 증명을 우선 확인하고 재요청 응답까지 없어도 대조한다',async()=>{
  const job=makeJob();
  job.send.mockRejectedValue(failure('unavailable'));
  job.inspect.mockResolvedValueOnce({state:'pending'});
  await expect(settleWrite(job)).resolves.toMatchObject({recovered:true,record:saved.record});
  expect(job.send).toHaveBeenCalledTimes(2);
  expect(job.inspect).toHaveBeenCalledTimes(3);
  expect(job.inspect.mock.invocationCallOrder[0]).toBeLessThan(job.send.mock.invocationCallOrder[1]);
});
test('미저장이 계속되어도 두 번을 초과해서 쓰지 않는다',async()=>{
  const job=makeJob();
  job.send.mockRejectedValue(failure('unavailable'));
  job.inspect.mockResolvedValue({state:'pending'});
  await expect(settleWrite(job)).rejects.toMatchObject({code:'unknown'});
  expect(job.send).toHaveBeenCalledTimes(2);
});
test('저장 확인 조회만 재시도하고 재확인 버튼은 절대 전송하지 않는다',async()=>{
  const job=makeJob();
  job.inspect.mockRejectedValueOnce(failure('network-request-failed'));
  await expect(settleWrite({...job,inspectOnly:true})).resolves.toMatchObject({record:saved.record});
  expect(job.send).not.toHaveBeenCalled();
  expect(job.inspect).toHaveBeenCalledTimes(3);
  job.inspect.mockResolvedValue({state:'pending'});
  await expect(settleWrite({...job,inspectOnly:true})).rejects.toMatchObject({code:'unknown'});
  expect(job.send).not.toHaveBeenCalled();
});
test('원본 재조회까지 끊길 때 별도 저장 없이 사용자가 확인을 재개할 수 있다',async()=>{
  const job=makeJob();
  await expect(settleWrite({...job,fault:'offline'})).rejects.toMatchObject({code:'unavailable'});
  await expect(settleWrite({...job,inspectOnly:true,fault:'offline'})).resolves.toMatchObject({record:saved.record});
  expect(job.send).toHaveBeenCalledTimes(1);
});
test.each([{state:'undone',record:saved.record},{state:'saved',record:'other'},{state:'saved'},{state:'pending'}])(
  '지연 대조가 달라지면 저장 성공을 표시하지 않는다 %j',async changed=>{
    const job=makeJob();
    job.inspect.mockResolvedValueOnce(saved).mockResolvedValueOnce(changed);
    await expect(settleWrite(job)).rejects.toMatchObject({code:'aborted'});
    expect(job.send).toHaveBeenCalledTimes(1);
  }
);
test('되돌리기 응답 누락 시에도 재실행하지 않고 복원 결과만 확인한다',async()=>{
  const job=makeJob();
  job.send.mockRejectedValue(failure('unavailable'));
  job.inspect.mockResolvedValue({record:saved.record,state:'undone'});
  await expect(settleWrite({...job,rollback:true})).resolves.toMatchObject({restored:true,canUndo:false});
  expect(job.send).toHaveBeenCalledTimes(1);
  expect(job.inspect).toHaveBeenCalledTimes(2);
});
test.each(['permission-denied','aborted','resource-exhausted','invalid-argument'])(
  '권한·변경·한도·입력 오류는 재실행 대상이 아니다 %s',async code=>{
    const job=makeJob();
    const error=failure(code);
    job.send.mockRejectedValue(error);
    await expect(settleWrite(job)).rejects.toBe(error);
    expect(job.send).toHaveBeenCalledTimes(1);
    expect(job.inspect).not.toHaveBeenCalled();
    expect(explainFailure(error)).toBeTruthy();
  }
);
test('조회 응답을 기다리는 동안 취소하면 이후 재시도와 결과 전달을 중단한다',async()=>{
  const job=makeJob();
  job.inspect.mockImplementationOnce(async()=>{
    job.check.mockImplementation(()=>{throw Error('취소');});
    return saved;
  });
  await expect(retryRead(job.inspect,job.check,job.notice)).rejects.toThrow('취소');
  expect(job.inspect).toHaveBeenCalledTimes(1);
  expect(job.notice).not.toHaveBeenCalled();
});
test('취소 후 승인 내역의 미저장 응답이 뒤늦게 도착해도 다시 쓰지 않는다',async()=>{
  const job=makeJob();
  job.inspect.mockImplementationOnce(async()=>{
    job.check.mockImplementation(()=>{throw Error('취소');});
    return {state:'pending'};
  });
  await expect(settleWrite({...job,fault:'before'})).rejects.toThrow('취소');
  expect(job.send).not.toHaveBeenCalled();
});
