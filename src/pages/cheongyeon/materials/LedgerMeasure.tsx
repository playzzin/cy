import React from 'react';
import { ledgers, millimeters } from './catalog';
import { Choice, SelectChoice } from './catalogSelection';
import './LedgerMeasure.css';

const standards = [
    ['length','부재 자체','부재 양 끝 사이'],
    ['shoring','동바리','기둥 중심에서 중심까지'],
    ['scaffold','비계','기둥 중심에서 중심까지'],
];

export function LedgerMeasure({choice,select}: {choice: Choice; select:SelectChoice}) {
    const row = ledgers.find(([model])=>model === choice.model) ?? ledgers[0];
    const method = Math.max(0, standards.findIndex(([key])=>key === choice.measure));
    const difference = millimeters(row[2]) - millimeters(row[3]);
    const ratio = millimeters(row[1])/millimeters(ledgers[0][1]);
    return <section className="mc-measure" aria-label="수평재 치수 비교">
        <div className="mc-measure-head">
            <h2>수평재 치수 비교</h2>
            <label>모델 <select aria-label="수평재 모델" value={row[0]} onChange={e=>select({model:e.target.value})}>
                {ledgers.map(([model])=><option key={model}>{model}</option>)}
            </select></label>
        </div>
        <figure data-method={method} style={{'--member-scale':ratio} as React.CSSProperties}>
            <div role="status" aria-atomic="true">
                {row[0]} · {standards[method][1]} · {standards[method][2]}
                <strong>{row[1+method]} <small>mm</small></strong>
            </div>
            <div aria-hidden="true" className="mc-beam">
                <i className="mc-upright" /><i className="mc-upright" />
                <span><i /><i /></span>
                <div className="mc-dimension" />
            </div>
            <figcaption>측정 기준 개념도 · 결합부 확대 표시</figcaption>
        </figure>
        <div className="mc-measure-options" role="group" aria-label="측정 기준">
            {standards.map(([id,name],i)=><button type="button" key={id} aria-pressed={method===i}
                onClick={()=>select({model:row[0],measure:id})}>
                <span>{name}</span><strong>{row[1+i]} <small>mm</small></strong>
            </button>)}
        </div>
        <div className="mc-measure-diff">동바리와 비계의 기둥 간격 차이 <strong>{difference} mm</strong></div>
    </section>;
}
