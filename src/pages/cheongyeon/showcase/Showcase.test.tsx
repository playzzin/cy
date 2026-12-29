import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { assets, defaults, parseContent, publicProjects, readContent, serialize } from './content';
import { historyProjects } from '../historyProjectData';
import { floors, profile } from './Atlas';
import { monthly } from './NetworkTour';
import { reel } from './Presentation';
import Editor, { draftFromSite } from './Editor';
import { WorkDay } from './Day';
import { Preview } from './content';

jest.mock('./content',()=>({...jest.requireActual('./content'),readContent:jest.fn(),publish:jest.fn()}));
const sample={name:'가상 현장',address:'경기도 안산시',startDate:'2024-01-04',endDate:'2025-10-15',phone:'private',id:'private'};
const project={...draftFromSite(sample,1000),contractor:'시공',partner:'협력',scale:'지하 3층 ~ 지상 20층'};
const pic='0ab16991-47c5-486e-9f44-dba2a1241adb.webp';
const example={...defaults,featured:[1000,1],projects:[project],details:{1:{photos:[pic],milestones:['공정 기록']}}};

it('keeps ERP keys out of the public CSV and restores the approved order, pictures and dates',()=>{
    const csv=serialize(example);
    expect(csv).not.toContain('private');
    const data=parseContent(csv);
    expect(data).toEqual(example);
    const rows=publicProjects({data});
    expect(rows.ordered.slice(0,2).map(p=>p.id)).toEqual([1000,1]);
    expect(rows.ordered[0]).toMatchObject({startMonth:1,endMonth:10});
    expect(rows.ordered[1].photos.slice(1)).toEqual(historyProjects[0].photos);
    expect(rows.projects.length).toBe(historyProjects.length+1);
    expect(Array.from(assets(data))).toEqual([pic]);
});
it.each([
    {...example,video:'https://evil.invalid'},
    {...example,projects:[{...project,end:'2020-10'}]},
    {...example,projects:[{...project,worker:'private'}]},
    {...example,featured:[1,1]},
    {...example,featured:[777]},
    {...example,brands:{0:{logo:'https://external.invalid/file'}}},
    {...example,specs:[{page:9,name:'수직재',value:'규격',source:''}]},
    {...example,motion:{home:{auto:true,speed:22}}}
])('rejects unsupported public content %#',value=>{
    expect(()=>serialize(value as typeof defaults)).toThrow();
});
it('uses explicit above-ground levels only and keeps unknown areas out of geographical counts',()=>{
    expect(floors('지하 4층부터 지상 최고 42층')).toBe('40층 이상');
    expect(floors('지하 4층')).toBe('층수 미분류');
    expect(profile(historyProjects[0]).region).toBe('경기');
    expect(profile({...historyProjects[0],location:''}).region).toBe('지역 미분류');
});
it('has exactly seven meeting chapters and sums only received days',()=>{
    expect(reel.map(([,t])=>t)).toEqual([15,20,15,25,20,25,20]);
    const base={workers:1,teams:1,sites:1,reports:1,manDays:1.2};
    expect(monthly({state:'current',report:{updatedAt:1,through:'2026-03-04',days:[
        {...base,date:'2026-01-01'},{...base,date:'2026-01-03'},{...base,date:'2026-03-01'}
    ]}}).map(v=>v.value)).toEqual([2.4,1.2]);
});
it('supports manual day selection with autoplay disabled',()=>{
    render(<Preview.Provider value={{data:{...defaults,motion:{home:{auto:false,speed:1}}}}}><WorkDay/></Preview.Provider>);
    fireEvent.click(screen.getByRole('button',{name:'월말'}));
    expect(screen.getByText(/급여명세서/,{selector:'span'})).toBeVisible();
    expect(screen.getByRole('button',{name:'하루 재생'})).toBeEnabled();
});
it('requires preview and approval after every edit before publishing',async()=>{
    HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    HTMLDialogElement.prototype.close=function(){this.open=false;};
    (readContent as jest.Mock).mockResolvedValue(defaults);
    const {publish}=await import('./content');
    render(<Editor close={()=>{}}/>);
    const add=await screen.findByText('대표 프로젝트에 추가');
    await waitFor(()=>expect(add).toBeEnabled());
    fireEvent.click(add);
    fireEvent.click(screen.getByText('공개 전 미리보기'));
    expect(publish).not.toHaveBeenCalled();
    expect(screen.getByText('승인한 자료 공개')).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('계속 편집'));
    fireEvent.click(screen.getByText('공개 전 미리보기'));
    expect(screen.getByText('승인한 자료 공개')).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('승인한 자료 공개'));
    await screen.findByText('공개 자료를 저장했습니다.');
    expect(publish).toHaveBeenCalledTimes(1);
});
