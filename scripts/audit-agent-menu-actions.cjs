// Audit literal ERP routes and reachable local view components. No app execution,
// database, keys, or browser data. A source match alone never authorizes a control.
const fs=require('node:fs');
const path=require('node:path').posix;
const ts=require('typescript');
const screens=require('./agent-menu-fixtures.cjs').configuredScreens();
screens.delete('/reports/ai-workspace');
screens.set('/support/expense-claim-input','경비입력');
const abs=file=>require('node:path').join(__dirname,'..',file);
const source=file=>ts.createSourceFile(file,fs.readFileSync(abs(file),'utf8'),ts.ScriptTarget.Latest,true);
const walk=(node,fn)=>{fn(node);ts.forEachChild(node,child=>walk(child,fn));};
const resolve=(file,spec)=>{
  if(!spec?.startsWith('.'))return;
  const base=path.join(path.dirname(file),spec);
  return ['.tsx','/index.tsx','.ts','/index.ts'].map(s=>base+s).find(f=>fs.existsSync(abs(f)));
};
function imports(file,tree){
  const names=new Map();
  for(const node of tree.statements){
    if(ts.isImportDeclaration(node)&&node.importClause){
      const fileName=resolve(file,node.moduleSpecifier.text);
      if(!fileName)continue;
      const spec=node.importClause;
      if(spec.name)names.set(spec.name.text,fileName);
      for(const item of spec.namedBindings?.elements||[])names.set(item.name.text,fileName);
    }
    if(ts.isVariableStatement(node))for(const d of node.declarationList.declarations){
      const match=d.initializer?.getText().match(/import\(['"](.+?)['"]\)/);
      if(match)names.set(d.name.getText(),resolve(file,match[1]));
    }
  }
  return names;
}
const jsx=n=>ts.isJsxElement(n)?n.openingElement:ts.isJsxSelfClosingElement(n)?n:null;
const attr=(el,k)=>el.attributes.properties.find(p=>p.name?.getText()===k)?.initializer;
const app=source('src/App.tsx');
const modules=imports('src/App.tsx',app);
const teamPath='src/routes/teamMenuPages.ts';
const teamFile=source(teamPath);
const loaders=imports(teamPath,teamFile);
const teams=new Map();
walk(teamFile,n=>{
  if(!ts.isPropertyAssignment(n)||!ts.isStringLiteral(n.name))return;
  const fn=n.initializer.getText();
  teams.set(n.name.text,loaders.get(fn)||resolve(teamPath,fn.match(/import\(['"](.+?)['"]\)/)?.[1]));
});
walk(app,node=>{
  if(!ts.isVariableDeclaration(node))return;
  const arg=node.initializer?.getText().match(/^React.lazy\((?:teamMenuPages\[['"](.+?)['"]\]|(loadMaterialWorkspace))\)$/);
  if(arg)modules.set(node.name.getText(),arg[1]?teams.get(arg[1]):loaders.get(arg[2]));
});
const linked=new Map();
function route(node,base=''){
  const tag=jsx(node);
  if(tag?.tagName.getText()==='Route'){
    const name=attr(tag,'path')?.text;
    if(name)base=(name.startsWith('/')?name:base+'/'+name).replace(/\/\*$/,'');
    const view=attr(tag,'element');
    if(view)walk(view,n=>{
      const file=modules.get(jsx(n)?.tagName.getText());
      if(file&&!/\/(?:PrivateRoute|AgentAccess|TeamWorkflowGate|ProtectedRouteShell|DashboardLayout)\./.test(file))
        linked.set(base,file);
    });
  }
  ts.forEachChild(node,n=>route(n,base));
}
route(app);
linked.set('/payroll/buyback-ledger',linked.get('/payroll/field-buyback'));
linked.set('/payroll/monthly-wage-payment',linked.get('/payroll/wage-payment'));
const cache=new Map();
const clean=s=>s?.replace(/\s+/g,'').trim()||'';
function examine(file){
  if(cache.has(file))return cache.get(file);
  const tree=source(file);
  const names=imports(file,tree);
  const children=new Set();
  const controls=[];
  walk(tree,node=>{
    const el=jsx(node);
    if(!el)return;
    const tag=el.tagName.getText();
    const imported=names.get(tag);
    if(imported?.endsWith('.tsx')&&!/\/(?:layout|icons|ai-workspace)\//.test(imported))children.add(imported);
    if(!/button|btn/i.test(tag)||!attr(el,'onClick'))return;
    const texts=[];
    walk(node,c=>{if(ts.isJsxText(c))texts.push(c.text);});
    const labels=[attr(el,'aria-label')?.text,attr(el,'title')?.text,texts.join('')].map(clean).filter(v=>v&&v.length<=32);
    for(const label of new Set(labels)){
      if(!/조회|찾기|새로|불러|관리|내보|인쇄|엑셀|excel|pdf|다운|작성|추가|등록|신규|입력|수정|편집|출력|저장|검색|변경|생성|만들기|확인|요청|내역|발급|분석|파일|업로드|신청|보내기|복사|미리보기|내려|xlsx|검사|Refresh|Loadmore/i.test(label))continue;
      controls.push({file,line:tree.getLineAndCharacterOfPosition(el.getStart()).line+1,label,handler:attr(el,'onClick').getText().slice(1,-1).replace(/\s+/g,' ').slice(0,100)});
    }
  });
  const entry={children:[...children],controls};
  cache.set(file,entry);return entry;
}
function inventory(){
  return [...screens].map(([route,name])=>{
    const page=linked.get(route.split('?')[0]);
    const seen=new Set();
    const controls=[];
    const scan=(file,depth)=>{
      if(!file||seen.has(file)||depth>5)return;
      seen.add(file);
      const view=examine(file);
      controls.push(...view.controls);
      view.children.forEach(c=>scan(c,depth+1));
    };
    scan(page,0);
    return {route,name,page,controls};
  });
}
// Check the reviewed list against current source, never generate grants from a scan.
function check(data){
  const assert=require('node:assert/strict');
  const tsFile=source('src/features/ai-workspace/menuSourceMap.ts');
  const registered=new Map();
  walk(tsFile,n=>{
    if(!ts.isVariableDeclaration(n)||n.name.getText()!=='sourceMap')return;
    for(const row of n.initializer.properties){
      assert(ts.isStringLiteral(row.name)&&!registered.has(row.name.text));
      registered.set(row.name.text,row.initializer.properties.map(prop=>[prop.name.getText(),prop.initializer.elements.map(e=>e.text)]));
    }
  });
  assert.deepEqual([...registered.keys()].sort(),data.map(d=>d.route).sort());
  const counts={read:0,add:0,edit:0,output:0};
  let labels=0;
  for(const {route,page,controls} of data){
    assert(page,route+' has no source component');
    for(const [mode,candidates] of registered.get(route)){
      assert(Object.hasOwn(counts,mode));
      if(candidates.length)counts[mode]++;
      for(const text of candidates){
        assert(controls.some(c=>c.label===text),route+' '+mode+' no longer has '+text);
        labels++;
      }
    }
  }
  console.log({routes:registered.size,labels,pathsWithSourceButtons:counts});
}
if(require.main===module){
  const data=inventory();
  if(process.argv.includes('--check'))check(data);
  else console.log(JSON.stringify(data,null,2));
}
module.exports={inventory,screens};
