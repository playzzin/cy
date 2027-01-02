// Only existing internal ERP pages. Never accept a URL from the frame or a model.
export const deskRoutes: Readonly<Record<string,readonly string[]>>={
  payroll:['/payroll/monthly-wage','/office/payroll-check'],
  settlement:['/payroll/team-settlement','/office/team-settlement'],
  daily:['/reports/daily','/reports/daily-v2','/manpower/site-daily-report','/manpower/team-worker-daily-report'],
  expenses:['/support/team-expense-requests','/support/expense-claims'],
  inbound:['/materials/transactions','/materials/inventory'],
  outbound:['/materials/transactions','/materials/inventory'],
  estimates:['/estimate/list','/estimate/manage'],
  progress:['/payroll/progress-claims'],
  sites:['/site/management','/manpower/site-management'],
  workers:['/database/manpower-db','/manpower/team-worker-detail'],
  companies:['/database/company-db'],
  teams:['/database/team-db','/manpower/team-management'],
  rooms:['/support/accommodation'],
  cars:['/support/vehicles'],
};
export function deskRoute(key:string,index:number){
  if(!Number.isInteger(index)||!Object.prototype.hasOwnProperty.call(deskRoutes,key))return;
  return deskRoutes[key][index];
}
