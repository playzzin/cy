import React from 'react';
import { Link } from 'react-router-dom';
import { widths } from './catalog';
import type { PartChoice, PartSpec } from './partSpecs';

interface Props {
    spec:PartSpec;
    onChange:(next:PartChoice)=>void;
}

export default function PartDimensions({spec,onChange}:Props) {
    const {name,block,row,choice,options,href,platform,memberLength}=spec;
    return <div className="mc-dimensions">
        <label>{name} · {spec.access ? '폭 × 길이' : block.headers[0]}
            <select aria-label={name+' 규격 선택'} value={choice.index}
                onChange={e=>onChange({...choice,index:Number(e.target.value)})}>
                {options.map((option,n)=><option value={n} key={n}>{option.row[spec.access ? 1 : 0]}</option>)}
            </select>
        </label>
        {platform && <label>발판 폭
            <select aria-label="발판 폭 선택" value={choice.width}
                onChange={e=>onChange({...choice,width:Number(e.target.value)})}>
                {widths.map(n=><option key={n} value={n}>{n} mm</option>)}
            </select>
        </label>}
        <dl>
            {memberLength && <><dt>부재 자체 길이</dt><dd>{memberLength}</dd></>}
            {row.slice(1).map((value,j)=><React.Fragment key={j}>
                <dt>{block.headers[j+1]}</dt><dd>{platform && j===1 ? choice.width : value}</dd>
            </React.Fragment>)}
        </dl>
        <p>{name==='멍에재' ? '청연 자재 품목표 · 길이 mm' : spec.access ? '명진공업 공개 규격 예시 · mm' : '카탈로그 참고 규격 · 치수 mm · 중량 kg'}</p>
        <Link to={href}>선택 규격 열기 →</Link>
    </div>;
}
