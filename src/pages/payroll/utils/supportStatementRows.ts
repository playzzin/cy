import {roundManDay} from '../../../utils/manDayMath';
import {createEmptyRow,sumDaysForMonth,type LaborStatementRow} from './laborStatementWorkbook';

type SupportEntry={
  workerId:string;workerName:string;workerTeamName?:string;teamName?:string;date:string;
  billingUnitPrice:number;billingAmount:number;manDay:number;
};

// Use the same worker/rate grouping for the payroll editor and verified agent exports.
export function buildSupportRows<T extends SupportEntry>(entries:readonly T[],profile:(entry:T)=>Partial<LaborStatementRow>){
  const rows: LaborStatementRow[] = [];
  const byWorkerAndRate = new Map<string, LaborStatementRow>();
  for (const entry of entries) {
      const day = Number(entry.date.slice(8, 10));
      if (day < 1 || day > 31 || !Number.isInteger(day)) continue;
      const key = JSON.stringify([entry.workerId || entry.workerName, entry.billingUnitPrice]);
      let row = byWorkerAndRate.get(key);
      if (row) {
          // The ledger rounds each entry. Keep separate lines when combining them would change the billed won.
          const previousDays = sumDaysForMonth(row.days, 31);
          const rate = entry.billingUnitPrice;
          if (Math.round(roundManDay(previousDays + entry.manDay) * rate) !== Math.round(previousDays * rate) + entry.billingAmount) row = undefined;
      }
      if (!row) {
          row = {
              ...createEmptyRow(rows.length + 1), ...profile(entry), workerId: entry.workerId, workerName: entry.workerName,
              unitPrice: String(entry.billingUnitPrice), teamName: entry.workerTeamName || entry.teamName || '',
          };
          rows.push(row);
          byWorkerAndRate.set(key, row);
      }
      row.days[day - 1] = String(roundManDay(Number(row.days[day - 1]) + entry.manDay));
  }
  return rows;
}
