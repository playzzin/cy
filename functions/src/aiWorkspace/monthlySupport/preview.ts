import type {context} from './access';
import {hash} from '../routines/storage';
import {Filter,Month,report} from './ledger';

// Plans and manual reports must use the exact same rows, rates and stale-source check.
export function supportPreview(a:Awaited<ReturnType<typeof context>>,filter:Filter){
  const doc=a.docs.find(d=>d.id===filter.month)!;
  const data=report(doc.data() as Month,filter);
  return {...data,filter,proof:hash([a.revision,filter,data])};
}
