import { diameters, ledgers, sheets, widths, type Sheet } from './catalog';
import { catalogLink, rowChoice } from './catalogSelection';

type Part = NonNullable<Sheet['assembly']>['parts'][number];
export type PartChoice = { index:number; width:number };
export const defaultPartChoice:PartChoice = {index:0,width:widths[widths.length-1]};

export type Dimension = {
    axis:'length'|'span'|'width'|'diameter';
    text:string;
};

export function getPartSpec([name,,page]:Part, choice=defaultPartChoice) {
    const sheet=sheets.find(s=>s.page===page)!;
    const options=sheet.blocks.flatMap((block,b)=>block.rows.flatMap((row,i)=>{
        const samePart = block.name === name || row[0] === name ||
            (name==='해치발판' && row[0]==='개폐형 발판') ||
            (name==='난간용 수평재' && block.name==='수평재') ||
            (name==='안전발판' && block.layout==='platform');
        return samePart ? [{block, row, b, i}] : [];
    }));
    const selected=options[choice.index];
    if (!selected) return undefined;
    const {block,row,b,i}=selected;
    const selection=rowChoice(block,b,i);
    const platform=block.layout==='platform';
    if (platform) selection.width=String(choice.width);
    const ledger=block.name==='수평재' ? ledgers.find(l=>l[0]===row[0]) : undefined;
    // Never use scene coordinates as catalog measurements. A ledger's own length
    // and the distance between upright centres are different specifications.
    let length:string|undefined;
    let width:string|undefined;
    let diameter:string|undefined;
    let widthLabel='폭';
    if (platform) {
        length=row[0];
        width=String(choice.width);
    } else if (ledger) {
        length=ledger[1];
        diameter=diameters.find(d=>d[0]==='수평재')?.[1];
    } else if (name==='수직재') {
        length=row[1];
        diameter=diameters.find(d=>d[2]===page && d[0].endsWith('수직재'))?.[1];
    } else if (name==='대각재' || name==='대각가새') {
        length=row[block.headers.indexOf('길이 L')];
        width=row[block.headers.findIndex(h=>h.startsWith('폭 '))];
        widthLabel='적용 폭';
    } else if (page===8) {
        [diameter,length]=row[1].split(' × ');
        if (row[2]!=='—') width=row[2];
        widthLabel=name==='U헤드' ? '상부 폭' : '판 폭';
    } else if (page===14) {
        [diameter,length]=row.slice(1);
    } else if (page===25) {
        length=row[1];
    } else if (page===13) {
        [width,length]=row[1].split(' × ');
    }
    const dimensions=(solo:boolean):Dimension[]=>{
        const labels:Dimension[]=[];
        if (ledger && !solo) labels.push({axis:'span',text:'중심 간격 '+row[1]+' mm'});
        else if (length) {
            const kind=name==='잭 베이스'||name==='U헤드' ? '나사봉' : name==='시스템 계단' ? '경사 길이' : '길이';
            labels.push({axis:'length',text:kind+' '+length+' mm'});
        }
        if (width) labels.push({axis:'width',text:widthLabel+' '+width+' mm'});
        if (diameter) labels.push({axis:'diameter',text:'Ø'+diameter.replace(/^Ø/,'')+' mm'});
        return labels;
    };
    return {
        name, page, block, row, options, choice, platform, dimensions,
        diameter:diameter ? Number(diameter.replace(/^Ø/,'')) : undefined,
        access:page===13,
        memberLength:ledger?.[1], href:catalogLink(page,selection),
        model:block.headers[0]==='모델' ? row[0] : undefined,
    };
}
export type PartSpec=NonNullable<ReturnType<typeof getPartSpec>>;
