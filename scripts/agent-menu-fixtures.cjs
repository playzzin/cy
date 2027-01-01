// Read static route declarations, never import the running app or any of its Firebase settings.
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');

function source(file){
  return ts.createSourceFile(file,fs.readFileSync(path.join(__dirname,'..',file),'utf8'),ts.ScriptTarget.Latest,true);
}
function configuredScreens(){
  const routes=new Set();
  const visit=(node,parent='',protectedRoute=false)=>{
    if(ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node)){
      const tag=ts.isJsxElement(node)?node.openingElement:node;
      if(tag.tagName.getText()==='Route'){
        const props=tag.attributes.properties;
        const attr=props.find(p=>p.name?.getText()==='path')?.initializer;
        if(props.some(p=>p.name?.getText()==='element'&&p.getText().includes('<ProtectedRouteShell')))protectedRoute=true;
        if(attr&&ts.isStringLiteral(attr)){
          const route=attr.text.startsWith('/')?attr.text:parent+'/'+attr.text;
          parent=route.replace(/\/\*$/,'');
          if(protectedRoute&&!/[:*]/.test(parent))routes.add(parent);
        }
      }
    }
    ts.forEachChild(node,c=>visit(c,parent,protectedRoute));
  };
  visit(source('src/App.tsx'));
  const linkMap=new Map();
  const labels=new Map();
  const collect=node=>{
    if(ts.isVariableDeclaration(node)&&node.name.getText()==='MENU_PATHS'&&ts.isObjectLiteralExpression(node.initializer)){
      for(const prop of node.initializer.properties){
        if(!ts.isPropertyAssignment(prop)||!ts.isStringLiteral(prop.name))continue;
        const route=ts.isStringLiteral(prop.initializer)?prop.initializer.text:
          prop.initializer.getText()==='SITE_MANAGEMENT_PATH'?'/site/management':'';
        const base=route.split('?')[0];
        // Only literal protected ERP screens. Public site, stale aliases and outbound navigation stay out.
        if(!routes.has(base)||/^\/(?:cheongyeon|company\/landing|dashboard2$)/.test(base))continue;
        labels.set(prop.name.text,route);
      }
    }
    ts.forEachChild(node,collect);
  };
  collect(source('src/constants/menuPaths.ts'));
  for(const [text,route] of labels)if(!linkMap.has(route))linkMap.set(route,text);
  if(linkMap.size<160)throw Error('ERP menu fixture inventory could not be verified');
  return linkMap;
}
function remainingGroups(existing){
  const groups=new Map();
  const areas={
    admin:'관리자',database:'통합 DB',payroll:'급여·세무',materials:'자재',jeonkuk:'전국 인력',reports:'출력 관리',
    office:'사무실',support:'지원 관리',manpower:'인력',assignment:'배정',estimate:'견적',hr:'인사',settings:'설정'
  };
  for(const [route,text] of configuredScreens()){
    if(existing.has(route))continue;
    const area=route.split('/')[1].split('?')[0];
    const key=Object.hasOwn(areas,area)?area:'other';
    const group=groups.get(key)||{text:areas[key]||'그 외 업무',id:'demo-erp-'+key,icon:'faCube',sub:[]};
    group.sub.push({text,path:route,id:'demo-erp-link-'+route.replace(/[^a-z0-9]+/ig,'-'),icon:'faCube'});
    groups.set(key,group);
  }
  return [...groups.values()];
}
module.exports={configuredScreens,remainingGroups};
