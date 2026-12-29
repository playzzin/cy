import { sheets, type Access } from './catalog';
import type { SystemPage } from './materialRig';
import type { PartSpec } from './partSpecs';

// Presentation order only. No assembly, compatibility or load calculation is inferred.
export function presentation(page:SystemPage,access:Access) {
    const parts=sheets.find(s=>s.page===page)!.assembly!.parts;
    const order=page===5 ? [5,0,4,1,2,3,6] : access==='stairs' ? [5,0,1,2,8,4] :
        access==='hatch' ? [5,0,1,2,3,6,7,4] : [5,0,1,2,3,4];
    return order.map(part=>({part,name:parts[part][0]}));
}

export const presets={iso:'전체',front:'정면',side:'측면',top:'상부'};
export const accessOptions=[['기본 발판',3],['해치·사다리',6],['워킹타워',8]] as const;
export type Preset=keyof typeof presets;

export function describeSpec(spec:PartSpec,solo:boolean) {
    const {name,model,dimensions,block,row,page,memberLength}=spec;
    const weight=row[block.headers.indexOf('중량 (kg)')];
    const thickness=row[block.headers.indexOf('판 두께')];
    const metrics=dimensions(solo).map(d=>d.text);
    if (thickness && thickness!=='—') metrics.push('판 두께 '+thickness+' mm');
    if (weight && weight!=='—') metrics.push('중량 '+weight+' kg');
    const fromSection=memberLength || name==='수직재';
    const source=(fromSection ? '4·' : '')+page+(memberLength ? '·15' : '')+'쪽';
    return {title:model ? name+' '+model : name,metrics,source};
}

export function partSummary(spec:PartSpec) {
    const {title,metrics,source}=describeSpec(spec,false);
    if (spec.memberLength) metrics.push('부재 길이 '+spec.memberLength+' mm');
    return title+' | '+metrics.join(' · ')+' ('+source+')';
}

export function inquiryText(label:string,items:string[]) {
    return [label+' 자재 견적 문의',...items.map(line=>'• '+line),
        '청연ENG 자재 카탈로그 기준 · 수량과 현장 적용 조건은 별도 협의'].join('\n');
}
