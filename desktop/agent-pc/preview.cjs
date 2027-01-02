'use strict';
// Optional stand-alone host when the full local ERP API is not already using 5001.
// Firebase onCall retains its own authentication checks. No production endpoints.
const express=require('express');
const projectId='cy-erp-staging-9c1e4';
const base='/'+projectId+'/asia-northeast3/';
function preview(){
  const admin=require('../../functions/node_modules/firebase-admin');
  if(admin.apps.length)throw Error('Start preview in a separate process');
  Object.assign(process.env,{
    GCLOUD_PROJECT:projectId,FIREBASE_CONFIG:JSON.stringify({projectId}),FUNCTIONS_EMULATOR:'true',
    FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',
    FIREBASE_STORAGE_EMULATOR_HOST:'127.0.0.1:9199'
  });
  admin.initializeApp({projectId,storageBucket:projectId+'.appspot.com'});
  const {localOrigin,pcKeys}=require('../../functions/lib/aiWorkspace/pcConnection');
  const {aiAgentWorkHub}=require('../../functions/lib/aiWorkspace/workHub');
  const {aiAgentPermissions}=require('../../functions/lib/aiWorkspace/positionPolicy');
  require('./start.cjs');
  const app=express();
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    if(!localOrigin(req))return res.sendStatus(403);
    res.set('Cache-Control','no-store');
    next();
  });
  app.use(express.json({limit:'8kb'}));
  function register(name,allowed,fn){
    const endpoint=base+name;
    app.options(endpoint,fn);
    app.post(endpoint,(req,res)=>{
      if(!Object.hasOwn(allowed,req.body?.data?.action))return res.sendStatus(403);
      return fn(req,res);
    });
  }
  register('aiAgentPermissions',{status:true},aiAgentPermissions);
  register('aiAgentWorkHub',pcKeys,aiAgentWorkHub);
  return app;
}
if(require.main===module){
  preview().listen(5001,'127.0.0.1',()=>console.log('CY PC lab · 127.0.0.1:5001'));
}
module.exports={preview};
