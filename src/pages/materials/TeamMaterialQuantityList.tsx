import React, { useMemo, useState } from 'react';
import type { Material } from '../../types/materials';
import { sortMaterialDisplayRows } from '../../utils/materialOrdering';
import { getMaterialMasterCategory } from './materialMasterGrouping';

export const QUICK_QUANTITY_STEPS = [-1, -10, -100, 1, 10, 100];

export function matchesMaterialSearch(material: Material, term: string) {
    const query = term.trim().toLowerCase();
    return [material.itemName, material.spec, material.category, getMaterialMasterCategory(material)]
        .some(value => (value || '').toLowerCase().includes(query));
}

interface Props {
    materials: Material[];
    quantities: Record<string, number>;
    search: string;
    onSearch: (value: string) => void;
    onQuantity: (id: string, value: string) => void;
    onStep: (id: string, value: number) => void;
}

export default function TeamMaterialQuantityList({ materials, quantities, search, onSearch, onQuantity, onStep }: Props) {
    const [limit, setLimit] = useState(10);
    const matches = useMemo(() => sortMaterialDisplayRows(materials.filter(item => matchesMaterialSearch(item, search))), [materials, search]);
    return <div className="team-material-quantities">
        <label>자재 검색<input type="search" value={search} placeholder="품명, 규격 검색"
            onFocus={e => e.currentTarget.scrollIntoView({ block: 'start' })} onChange={e => {
            setLimit(10);
            onSearch(e.target.value);
        }} /></label>
        <p role="status">{matches.length ? `검색 결과 ${matches.length}개` : '표시할 자재가 없습니다.'}</p>
        {matches.slice(0, limit).map(item => <div className="team-material-quantity" key={item.id}>
            <span><strong>{item.itemName}</strong><small>{[item.spec, item.unit].filter(Boolean).join(' · ')}</small></span>
            <input type="number" inputMode="numeric" min="0" step="1" placeholder="0"
                aria-label={`${item.itemName} ${item.spec} 수량`} value={quantities[item.id] || ''}
                onFocus={e => e.target.select()} onChange={e => onQuantity(item.id, e.target.value)} />
            <div className="team-material-steps">
                {QUICK_QUANTITY_STEPS.map(step => <button type="button" key={step}
                    aria-label={`${item.itemName} ${item.spec} 수량 ${step > 0 ? '+' : ''}${step}`}
                    disabled={step < 0 && !quantities[item.id]} onClick={() => onStep(item.id, step)}>
                    {step > 0 ? '+' : ''}{step}
                </button>)}
            </div>
        </div>)}
        {matches.length > limit && <button type="button" onClick={() => setLimit(limit + 10)}>자재 더 보기</button>}
    </div>;
}
