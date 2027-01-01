import {useLayoutEffect} from 'react';

export type Selection={key:string;ids:string[]};
export const selectionEvent='cy-agent-visible-selection';
const path='/jeonkuk/site-registration';
let current:Selection|undefined;
// Only visible, explicitly checked identifiers cross the screen boundary.
// A local filter change also invalidates the context when IDs happen to match.
export function useSiteSelection(selected:string[],visible:(string|undefined)[],search:string,includeClosed:boolean){
  const allowed=new Set(visible);
  const ids=JSON.stringify(selected.filter(id=>allowed.has(id)).sort());
  const allVisible=selected.length===JSON.parse(ids).length;
  useLayoutEffect(()=>{
    if(window.location.pathname!==path)return;
    const row={key:'sites',ids:allVisible?JSON.parse(ids):[]};
    current=row;
    window.dispatchEvent(new Event(selectionEvent));
    return ()=>{
      if(current===row)current=undefined;
      window.dispatchEvent(new Event(selectionEvent));
    };
  },[ids,allVisible,search,includeClosed]);
}
export function screenSelection(){
  return window.location.pathname===path?current:undefined;
}
