/** @jest-environment node */
import {Blob as NodeBlob} from 'buffer';
import {saveAs} from 'file-saver';
import ExcelJS from 'exceljs';
import {Desk,Report} from './monthlySupportModel';
import {buildMonthly,documents,exportMonthly,verifyBytes} from './monthlySupportFile';
import {buildSupportRows} from '../../pages/payroll/utils/supportStatementRows';
jest.mock('file-saver',()=>({saveAs:jest.fn()}));
jest.mock('./operations',()=>({isLab:true}));
beforeAll(()=>{Object.defineProperty(globalThis,'Blob',{value:NodeBlob,configurable:true});});
const desk:Desk={company:'가상',months:['2026-12'],anchor:'2027-01',canBank:true,canVoice:true,
  canExport:true,teams:[],sites:[],revision:'a'};
const line={site:'s1',id:'R1',date:'2026-12-02',workerId:'w1',workerName:'가상 작업자 w1',teamName:'1팀',target:'가상 외부팀',
  manDay:1.5,billingUnitPrice:230000,billingAmount:345000,expense:0};
const report:Report={filter:{month:'2026-12',team:'all',direction:'external',sites:[],accounts:false},proof:'p',
  days:4,amount:920000,extra:15000,count:3,workers:2,sheets:[
    {id:'s1',name:'A현장',rows:[line,{...line,id:'R2',date:'2026-12-07'}],amount:690000,days:3,extra:0},
    {id:'s2',name:'B현장',rows:[{...line,id:'R3',site:'s2',workerId:'w2',workerName:'가상 작업자 w2',
      manDay:1,billingAmount:230000,expense:15000}],amount:230000,days:1,extra:15000},
  ]};
beforeEach(()=>jest.clearAllMocks());
test.each([false,true])('기존 노무내역서 양식으로 두 시트와 후청구 재판독, 가상 계좌 포함 %s',async accounts=>{
  const r={...report,filter:{...report.filter,accounts}};
  const verify=jest.fn().mockResolvedValue(undefined);
  await exportMonthly(desk,r,verify);
  expect(verify).toHaveBeenCalledTimes(1);
  expect(saveAs).toHaveBeenCalledTimes(1);
  const blob=(saveAs as unknown as jest.Mock).mock.calls[0][0];
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(await blob.arrayBuffer());
  expect(workbook.worksheets.map(s=>s.name)).toEqual(['1 A현장','2 B현장']);
  const [a,b]=workbook.worksheets;
  expect(a.getCell(5,6).value).toBe(1.5);
  expect(a.getCell(5,11).value).toBe(1.5);
  expect(a.getCell(5,36).result).toBe(3);
  expect(a.getCell(5,38).result).toBe(690000);
  expect(b.getCell(b.rowCount,38).result).toBe(245000);
  expect(a.columnCount).toBe(accounts?42:39);
  expect(a.getRow(5).values).toEqual(accounts?expect.arrayContaining(['000-0100-001']):expect.not.arrayContaining(['000-0100-001']));
  b.getCell(5,6).value=0;
  await expect(verifyBytes(await workbook.xlsx.writeBuffer(),desk,r)).rejects.toThrow(/원본/);
});
test('내보내기 직전 권한 회수·금액 불일치·계좌 권한 누락은 다운로드를 막는다',async()=>{
  await expect(exportMonthly(desk,report,async()=>{throw new Error('권한 변경');})).rejects.toThrow(/권한/);
  await expect(exportMonthly(desk,{...report,amount:0},jest.fn())).rejects.toThrow(/원본/);
  expect(()=>documents({...desk,canBank:false},{...report,filter:{...report.filter,accounts:true}})).toThrow();
  expect(saveAs).not.toHaveBeenCalled();
});
test('같은 작업자와 단가여도 건별 반올림 합계가 달라지면 별도 행을 유지한다',()=>{
  const row={...line,billingUnitPrice:101,manDay:0.5,billingAmount:51};
  expect(buildSupportRows([row,row],()=>({}))).toHaveLength(2);
  expect(buildSupportRows([line,line],()=>({}))[0].days[1]).toBe('3');
});

test('검증된 파일의 준비와 다운로드를 분리하며 원본과 같은 캐시 값이라도 바뀐 수식을 거부한다',async()=>{
  const verify=jest.fn();
  const file=await buildMonthly(desk,report,verify);
  expect(verify).toHaveBeenCalledTimes(1);
  expect(saveAs).not.toHaveBeenCalled();
  expect(file.name).toMatch(/계좌 제외.xlsx/);
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.blob.arrayBuffer());
  const [a,b]=workbook.worksheets;
  const original=a.getCell(5,38).value;
  a.getCell(5,38).value={formula:'0',result:690000};
  await expect(verifyBytes(await workbook.xlsx.writeBuffer(),desk,report)).rejects.toThrow(/원본/);
  a.getCell(5,38).value=original;
  b.getCell(7,1).value='다른 날짜';
  await expect(verifyBytes(await workbook.xlsx.writeBuffer(),desk,report)).rejects.toThrow(/원본/);
  await expect(buildMonthly(desk,{...report,count:2},verify)).rejects.toThrow(/원본/);
  await expect(buildMonthly({...desk,canExport:false},report,verify)).rejects.toThrow(/원본/);
  expect(saveAs).not.toHaveBeenCalled();
});
test('전월 전체와 1팀 한 시트를 각각 다시 읽어 금액과 일별 공수를 확인한다',async()=>{
  const one={...report,filter:{...report.filter,team:'t1'},sheets:report.sheets.slice(0,1),count:2,days:3,workers:1,amount:690000,extra:0};
  const file=await buildMonthly({...desk,teams:[{id:'t1',name:'1팀'}]},one,async()=>{});
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.blob.arrayBuffer());
  expect(workbook.worksheets).toHaveLength(1);
  expect(file.name).toContain('1팀');
  const [sheet]=workbook.worksheets;
  expect([sheet.getCell(6,36).result,sheet.getCell(6,38).result]).toEqual([3,690000]);
  expect(saveAs).not.toHaveBeenCalled();
});
