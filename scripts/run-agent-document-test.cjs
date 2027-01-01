// Storage emulators on different ports still share the OS temp folder by default.
// Give this suite private blob storage before starting Firebase, including on Windows.
module.exports=function launch(projectId){
  const file={'demo-cy-agent-chat':'test-agent-chat-work.cjs','demo-cy-agent-intake':'test-agent-intake-lab.cjs','demo-cy-agent-monthly-support':'test-agent-monthly-support.cjs','demo-cy-agent-billing-consult':'test-agent-billing-consult.cjs','demo-cy-agent-statement-memo':'test-agent-statement-memo.cjs','demo-cy-agent-billing-transfer':'test-agent-billing-transfer.cjs','demo-cy-agent-daily-correction':'test-agent-daily-correction.cjs','demo-cy-agent-payroll-close':'test-agent-payroll-close.cjs','demo-cy-agent-balance':'test-agent-balance.cjs','demo-cy-agent-preclose':'test-agent-preclose.cjs','demo-cy-agent-materials':'test-agent-material-slips.cjs','demo-cy-agent-routines':'test-agent-routines.cjs','demo-cy-agent-workers':'test-agent-worker-request.cjs','demo-cy-agent-receipts':'test-agent-receipt-batch.cjs'}[projectId];
  if(!file)throw Error('Invalid demo project');
  const {mkdtempSync}=require('node:fs');
  const {join,resolve}=require('node:path');
  const {spawnSync}=require('node:child_process');
  const temp=mkdtempSync(join(require('node:os').tmpdir(),'cy-document-lab-'));
  const env={...process.env,TMP:temp,TEMP:temp,TMPDIR:temp};
  const options={cwd:resolve(__dirname,'..'),env,stdio:'inherit',windowsHide:true};
  const args=['emulators:exec','--only','auth,firestore,storage','--project',projectId,'--config','firebase.agent-receipts-test.json'];
  const command='node scripts/'+file+' --inside';
  const cli=process.env.FIREBASE_CLI_JS;
  const win=process.platform==='win32';
  const result=cli?spawnSync(process.execPath,[cli,...args,command],options)
    :spawnSync('firebase',[...args,win?'"'+command+'"':command],{...options,shell:win});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
};
