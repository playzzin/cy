// Load the existing model setting once. Never write credentials to a URL, file or command line.
const path=require('node:path');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const root=path.resolve(__dirname,'../..');
const upstream=path.join(root,'.firebase/freefall-src');
const {execFileSync}=require('node:child_process');
async function main(){
  if(execFileSync('git',['-C',upstream,'rev-parse','HEAD'],{encoding:'utf8'}).trim() !== 'fa158a33c32015ba89e0bc81e23e38678ca09824' ||
     execFileSync('git',['-C',upstream,'status','--porcelain','--','src'],{encoding:'utf8'}).trim())throw Error('Freefall v0.6.0 소스를 확인하세요.');
  const config=process.env.GEMINI_API_KEY?{apiKey:process.env.GEMINI_API_KEY,model:process.env.CY_FREEFALL_MODEL||'gemini-3.8-flash'}:
    await require('../../scripts/ai-workspace-live-settings.cjs').readWorkspaceAiSettings();
  if(!config.apiKey || !/^gemini-[\w.-]+$/.test(config.model))throw Error('Gemini 연결 설정이 필요합니다.');
  const env={};
  for(const key of ['PATH','SystemRoot','WINDIR','USERPROFILE','TEMP','TMP','LOCALAPPDATA','APPDATA','PLAYWRIGHT_BROWSERS_PATH','SystemDrive','COMSPEC','PROGRAMFILES','ProgramFiles(x86)'])
    if(process.env[key])env[key]=process.env[key];
  const file=process.argv[2]||'server.py';
  if(!['server.py','erp_test.py','trial.py','unseen.py','original.py','challenge.py'].includes(file)||
     !fs.existsSync(path.join(__dirname,file)))throw Error('실행 파일을 확인하세요.');
  const child=spawn('python',['-I','-B','-u','-X','utf8',file,...process.argv.slice(3)],{
    cwd:__dirname,stdio:['pipe','inherit','inherit'],windowsHide:true,env});
  child.stdin.end(JSON.stringify({apiKey:config.apiKey,model:config.model,
    ...(['trial.py','unseen.py','challenge.py'].includes(file)?{data:require('./fixtures.cjs')(),xlsx:require.resolve('xlsx/dist/xlsx.full.min.js')}:{})})+'\n');
  child.on('exit',code=>process.exitCode=code??1);
}
main().catch(e=>{console.error('Freefall 시작 실패',e.message?.includes('확인하세요')?e.message:'설정 또는 의존성을 확인해 주세요.');process.exitCode=1});
