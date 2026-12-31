// Only the local DEV fixture can request the same menu through the one-shot SDK.
// The live listener remains attached and takes precedence over the additional read.
import {rawAuth} from '../../config/firebaseAuth';
import type {Firestore} from 'firebase/firestore/lite';

let local:Firestore|undefined;
async function readLabDocument(uid:string,kind:'profile'|'menu') {
  const isFixture=()=>uid==='cy-agent-demo-dev'&&rawAuth.currentUser?.uid===uid&&
    rawAuth.currentUser.email==='agent-dev@example.test'&&rawAuth.emulatorConfig?.host==='127.0.0.1'&&
    rawAuth.emulatorConfig.port===9099&&rawAuth.app.options.apiKey==='localAgentTestKey'&&
    rawAuth.app.options.projectId==='cy-erp-staging-9c1e4';
  if(!isFixture())return;
  const lite=await import('firebase/firestore/lite');
  if(!local){
    const db=lite.getFirestore(rawAuth.app);
    lite.connectFirestoreEmulator(db,'127.0.0.1',8080);
    local=db;
  }
  const ref=kind==='menu'?lite.doc(local,'settings','menus_v12'):lite.doc(local,'users',uid);
  const snapshot=await lite.getDoc(ref);
  if(isFixture())return snapshot.data();
  return undefined;
}
export async function readLabProfile(uid:string) {
  const value=await readLabDocument(uid,'profile');
  if(value&&value.uid===uid&&value.email==='agent-dev@example.test')return value;
  return undefined;
}
export async function readLabMenu(uid:string) {
  const positions=(await readLabDocument(uid,'menu'))?.admin?.positionConfig;
  if(Array.isArray(positions)&&positions.length)return positions;
  return undefined;
}
