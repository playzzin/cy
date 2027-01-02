// Explicitly run only on a connected PC. Generates practice files in a fresh directory.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {sample,report}=require('../functions/lib/aiWorkspace/monthlySupport/ledger');
const {readExcel,tools}=require('../desktop/agent-pc/programs.cjs');
const {excel,pdf,excelTotalsMatch,summary}=require('../desktop/agent-pc/documents.cjs');
const {PDFDocument}=require('../functions/node_modules/pdf-lib');
(async()=>{
  const filter={month:'2026-12',team:'all',sites:[],accounts:false,direction:'external'};
  const data={...report(sample(filter.month,1),filter),filter};
  const root=path.resolve(__dirname,'../artifacts/agent-pc-lab');
  await fs.mkdir(root,{recursive:true});
  assert.equal((await fs.lstat(root)).isSymbolicLink(),false);
  const folder=await fs.mkdtemp(path.join(root,'verify-'));
  const xlsx=path.join(folder,'demo.xlsx'),print=path.join(folder,'demo.pdf');
  const book=await excel(data),doc=await pdf(data);
  await fs.writeFile(xlsx,book,{flag:'wx'});
  await fs.writeFile(print,doc,{flag:'wx'});
  const pages=(await PDFDocument.load(await fs.readFile(print))).getPageCount();
  console.log(path.relative(process.cwd(),folder),summary(data),'PDF pages',pages);
  if(!tools().includes('excel')||!process.argv.includes('--excel'))return console.log('Native Excel skipped');
  // The connector accepts a configured, installed PowerShell 7 host.
  const totals=await readExcel(xlsx,createHash('sha256').update(book).digest('hex'));
  assert.ok(excelTotalsMatch(data,totals));
  console.log('PASS native Excel readback sheets',totals.length);
})().catch(e=>{console.error(e.message);process.exitCode=1;});
