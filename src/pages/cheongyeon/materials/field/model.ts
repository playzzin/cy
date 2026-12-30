import type { Access } from '../catalog';

// Graphics coordinates only. These presets never supply dimensions, quantities or site records.
export const buildings = {
    apartment: {name:'아파트', bays:5, depth:3, floors:4},
    warehouse: {name:'물류센터', bays:7, depth:4, floors:2},
    retail: {name:'상업시설', bays:5, depth:4, floors:3},
};
export type Building=keyof typeof buildings;
export const lightNames=['새벽','주간','노을','야간'];
export const qualities=['자동','고품질','표준','절전'];
export const views=['전체','드론','현장소장','발판','계단','단면','자재'] as const;
export type View=typeof views[number];
export const story=[
    ['현장 전경','상공에서 골조와 현장 주변을 둘러봅니다.'],
    ['동바리 조립','단면을 열어 내부 지지 구조를 보여줍니다.'],
    ['비계 조립','건물 외벽을 따라 비계와 발판이 펼쳐집니다.'],
    ['결합부 확대','연결부의 판과 쐐기를 가까이 살펴봅니다.'],
    ['완성 전경','완성된 예시를 한 바퀴 돌아봅니다.'],
    ['구조 해체','비계와 동바리가 분리되는 모습을 봅니다.'],
] as const;
export const clamp=(v:number,min=0,max=1)=>Math.max(min,Math.min(max,v));
export const ease=(n:number)=>clamp(n)**2*(3-2*clamp(n));
export const storey=3.48;
export const span=2.4;
export function layout(type:Building){
    const {bays,depth,floors}=buildings[type];
    return {width:bays*span,depth:depth*span,levels:floors,height:floors*storey,bays,rows:depth};
}
export type FieldState={
    access?:Access;
    type:Building; time:number; quality:number; view:View; level:number; system:5|9;
    part:number; lid:boolean; xray:boolean; progress:number; playing:boolean;
    travel:number; reset:number; opacity:number;
    workshop?:boolean; reverse?:boolean; macro?:boolean; single?:boolean;
};
export function assembly(progress:number){
    const leaving=ease((progress-5)/.77);
    return {shoring:ease(progress-1)*(1-leaving),scaffold:ease(progress-2)*(1-leaving)};
}
export const layerProgress=(value:number,i:number,count:number)=>clamp(value*count-i);
export const walking=(view:View)=>view==='계단'||view==='발판';
export function stairPosition(t:number,front:number){
    const n=clamp(t)*4;
    const flight=Math.min(3,Math.floor(n)),along=n-flight,dir=flight%2?-1:1;
    const turn=flight===3?0:ease((along-.77)/.23);
    const climb=flight===3?along:clamp(along/.77);
    return {x:dir*(climb-.5)*1.98,y:(flight+climb)*storey/2+1.43,z:front+dir*(1-2*turn)*.34,
        angle:Math.PI*(flight+turn)};
}
