import React from 'react';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {LiveDeskLauncher,useDeskRange} from './LiveDeskLauncher';
let mockUid='tester';
const mockNavigate=jest.fn();
jest.mock('../../contexts/AuthContext',()=>({useAuth:()=>({currentUser:{uid:mockUid}})}));
jest.mock('../../config/deploymentEnvironment',()=>({isLiveDevelopment:true}));
jest.mock('react-router-dom',()=>({useNavigate:()=>mockNavigate,useLocation:()=>({pathname:'/payroll/monthly-wage',search:'?name=private&month=2025-12'})}));
function Screen(){
  useDeskRange('2026-11','team1');
  return <LiveDeskLauncher/>;
}
test('drawer is lazy and only shares allowed filters with its own local reporting frame',()=>{
  const view=render(<Screen/>);
  expect(screen.queryByTitle('운영 자료 조회 전용 도우미')).toBeNull();
  fireEvent.click(screen.getByText(/AI에게 묻기/));
  const frame=screen.getByTitle('운영 자료 조회 전용 도우미') as HTMLIFrameElement;
  const post=jest.spyOn(frame.contentWindow as Window,'postMessage').mockImplementation(()=>{});
  const send=(origin:string,data:unknown,source:Window|null=frame.contentWindow)=>
    act(()=>{window.dispatchEvent(new MessageEvent('message',{data,origin,source}));});
  send('https://example.org','cy:ready');send(window.origin,'cy:ready',window);
  expect(post).not.toHaveBeenCalled();
  send(window.origin,'cy:ready');
  expect(post).toHaveBeenCalledWith({kind:'cy:context',uid:'tester',open:true,path:'/payroll/monthly-wage',
    month:'2026-11',teamId:'team1',siteId:'',incomplete:false},window.origin);
  const link={kind:'cy:open-ledger',key:'daily',index:0,uid:'tester'};
  send(window.origin,{...link,uid:'different'});send(window.origin,{...link,key:'https://example.org'});
  send('https://example.org',link);
  expect(mockNavigate).not.toHaveBeenCalled();
  send(window.origin,link);
  expect(mockNavigate).toHaveBeenCalledWith('/reports/daily');
  send(window.origin,link);
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenLastCalledWith(expect.objectContaining({open:false}),window.origin);
  mockUid='dev-admin';view.rerender(<Screen/>);
  expect(screen.queryByTitle('운영 자료 조회 전용 도우미')).toBeNull();
  expect(screen.queryByText(/AI에게 묻기/)).toBeNull();
});
