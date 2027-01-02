'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {ensure}=require('./storage.cjs');

// Only constant executable paths and a connector-owned file, directory or fixed ERP URL.
const programs={
  excel:'C:/Program Files/Microsoft Office/Root/Office16/EXCEL.EXE',
  pdf:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  explorer:'C:/Windows/explorer.exe',
  aside:path.join(os.homedir(),'AppData/Local/Aside/CLI/current/aside.exe')
};
const tools=()=>Object.keys(programs).filter(key=>process.platform==='win32'&&fs.existsSync(programs[key]));
function verifierHost(){
  const configured=process.env.CY_PC_PWSH;
  const candidates=[configured,'C:/Program Files/PowerShell/7/pwsh.exe'].filter(Boolean);
  const installed=candidates.map(p=>path.resolve(p)).find(p=>
    /^C:\\Program Files\\(?:PowerShell\\7|WindowsApps\\[^\\]+\\dependencies\\native\\powershell)\\pwsh\.exe$/i.test(p)&&fs.existsSync(p));
  return installed||'C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';
}
// Do not forward API tokens or emulator configuration to desktop programs.
const appEnvironment=()=>Object.fromEntries(Object.entries(process.env).filter(([name])=>
  /^(SystemRoot|SystemDrive|windir|USERNAME|USERDOMAIN|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|ProgramData|ProgramFiles(?:\(x86\))?|CommonProgramFiles(?:\(x86\))?|HOMEDRIVE|HOMEPATH|PUBLIC)$/i.test(name)));

async function readExcel(file,digest){
  ensure(tools().includes('excel'),'이 PC에서 Excel을 찾을 수 없습니다.');
  try{
    const {stdout}=await promisify(execFile)(verifierHost(),
      ['-NoProfile','-NonInteractive','-File',path.join(__dirname,'read-excel.ps1'),'-WorkbookPath',file,'-ExpectedDigest',digest],
      {shell:false,windowsHide:true,timeout:30000,maxBuffer:65536,env:appEnvironment()});
    return JSON.parse(stdout);
  }catch{ensure(false,'Excel에서 원본 확인을 마치지 못했습니다. 파일 상태와 Excel 연결을 확인하세요.');}
}
// A bare URL can start an autonomous task in some CLI builds. Always select the
// local REPL explicitly and pass only this fixed navigation, never chat input.
async function openAside(execute=promisify(execFile)){
  const args=['repl','--host','local','--agent','other','--title','청연 ERP PC 작업 열기',
    "const desk=await openOrAttachTab('http://localhost:3000/reports/ai-workspace?pc=1');"+
    "await desk.bringToFront();await desk.waitForSelector('.cy-pc .pc-badge.pc-live',{timeout:15000});"+
    "if(desk.url()==='http://localhost:3000/reports/ai-workspace?pc=1')console.log('CY_PC_READY');"];
  let answer;
  try{
    answer=await execute(programs.aside,args,{shell:false,windowsHide:true,timeout:35000,maxBuffer:65536,env:appEnvironment()});
  }catch{ensure(false,'Aside에서 실습 화면을 확인하지 못했습니다. 로컬 연결과 가상 DEV 로그인을 확인하세요.');}
  ensure(answer.stdout?.split(/\r?\n/).some(line=>line.trim()==='CY_PC_READY'),'Aside에서 PC 화면 연결이 확인되지 않았습니다.');
}
function launch(key,target,run=spawn){
  ensure(tools().includes(key),'이 PC에 연결된 앱이 없습니다. 파일 받기를 이용하세요.');
  if(key==='aside')return openAside();
  const args=key==='excel'?['/r',target]:key==='pdf'?['--new-window',target]:[target];
  return new Promise((resolve,reject)=>{
    const child=run(programs[key],args,{shell:false,stdio:'ignore',windowsHide:false,env:appEnvironment()});
    child.once('error',reject);
    child.once('spawn',()=>{child.unref();resolve();});
  });
}
module.exports={tools,launch,readExcel,openAside};
