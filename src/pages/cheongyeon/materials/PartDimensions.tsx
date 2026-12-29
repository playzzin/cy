import React, {useState} from 'react';
import { Link } from 'react-router-dom';
import { sheets, widths, type Sheet } from './catalog';
import { catalogLink, rowChoice } from './catalogSelection';

// Use only spec rows already published for the selected component.
export default function PartDimensions({part}: {part:NonNullable<Sheet['assembly']>['parts'][number]}) {
    const [selected, setSelected] = useState(0);
    const [width,setWidth] = useState(String(widths[0]));
    const [name,,page] = part;
    const sheet=sheets.find(s=>s.page===page)!;
    const options=sheet.blocks.flatMap((block,b)=>block.rows.flatMap((row,i)=>{
        const samePart = block.name === name || row[0] === name ||
            (name==='난간용 수평재' && block.name==='수평재') ||
            (name==='안전발판' && block.layout==='platform');
        if (!samePart) return [];
        return [{block, row, b, i}];
    }));
    if(!options.length) return <Link to={catalogLink(page)}>{name} 규격 보기</Link>;
    const {block,row,b,i}=options[selected];
    const selection=rowChoice(block,b,i);
    if (block.layout==='platform') selection.width=width;
    return <div className="mc-dimensions">
        <label>{name} · {block.headers[0]}
            <select aria-label={name+' 규격 선택'} value={selected} onChange={e=>setSelected(Number(e.target.value))}>
                {options.map((option,n)=><option value={n} key={n}>{option.row[0]}</option>)}
            </select>
        </label>
        {block.layout==='platform' && <label>발판 폭
            <select aria-label="발판 폭 선택" value={width} onChange={event=>setWidth(event.target.value)}>
                {widths.map(n=><option key={n} value={n}>{n} mm</option>)}
            </select>
        </label>}
        <dl>{row.slice(1).map((value,j)=><React.Fragment key={j}>
            <dt>{block.headers[j+1]}</dt><dd>{value}</dd>
        </React.Fragment>)}</dl>
        <p>카탈로그 참고 규격 · 치수 mm · 중량 kg</p>
        <Link to={catalogLink(page,selection)}>선택 규격 열기 →</Link>
    </div>;
}
