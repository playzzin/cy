import { reject } from '../intakeFields';
export type Row = Record<string, any> & {id: string};
export type Data = Record<string, string | number>;
export type Tx = FirebaseFirestore.Transaction;
export type Choice = { id: string; label: string; group?: string };
export type Result = {
  title: string; note: string; metrics: [string,string][]; columns: string[]; rows: string[][];
  receipt?: string; saved?: boolean;
};
export const text = (v: unknown) => typeof v === 'string' ? v.trim() : '';
export function need(value: unknown, reason: string): asserts value {
  if (!value) reject('failed-precondition', reason);
}
export function dateOf(v: unknown) {
  const s = text(v);
  need(/^20\d\d-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s, '정확한 날짜를 선택해 주세요.');
  return s;
}
export function monthOf(v: unknown) {
  const s = text(v);
  need(/^20\d\d-(0[1-9]|1[0-2])$/.test(s), '귀속 월을 확인해 주세요.');
  return s;
}
export function numberOf(v: unknown) {
  if (typeof v !== 'number' && !(typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()))) return null;
  return Number.isFinite(+v) && Math.abs(+v) <= Number.MAX_SAFE_INTEGER ? +v : null;
}
export function numeric(v: unknown) {
  const n = numberOf(v);
  need(n !== null, '원본 숫자에 빈 값이나 오류가 있습니다. 원장에서 확인해 주세요.');
  return n;
}
export const money = (n: number | null) => n === null ? '자료 없음' : n.toLocaleString('ko-KR') + '원';
export function object(v: any): Record<string,any> {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return {}; } }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}
export function array(v: any): any[] {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v : [];
}
export function key(v: unknown): string {
  const s = text(v);
  need(typeof v === 'string' && s.length <= 160 && s && !/[\/\x00-\x1f]/.test(s) && !['.','..'].includes(s), '자료 식별자를 확인해 주세요.');
  return s;
}
export const docRow = (doc: FirebaseFirestore.DocumentSnapshot): Row => ({ ...doc.data(), id:doc.id });
export class Source<DB extends Pick<FirebaseFirestore.Firestore,'collection'>=FirebaseFirestore.Firestore> {
  constructor(readonly db: DB, readonly tx:Tx) {}
  async find(name:string, id:unknown) {
    const doc = await this.tx.get(this.db.collection(name).doc(key(id)));
    return doc.exists ? docRow(doc) : undefined;
  }
  async get(name:string, id:unknown) {
    const data = await this.find(name,id);
    need(data && !data.deletedAt, '선택한 원본을 찾을 수 없습니다. 목록을 다시 확인해 주세요.');
    return data;
  }
  async list(name:string, conditions: [string,FirebaseFirestore.WhereFilterOp,unknown][] = [], fields:string[] = [], limit=2000) {
    let query:FirebaseFirestore.Query = this.db.collection(name);
    for (const [field,op,value] of conditions) query=query.where(field,op,value);
    if (fields.length) query=query.select(...fields);
    const snap=await this.tx.get(query.limit(limit+1));
    need(snap.size<=limit,'조회 범위에 자료가 많습니다. 원본 화면에서 범위를 좁혀 확인해 주세요.');
    return snap.docs.map(docRow);
  }
}
export const active = (row: Row) => row.isActive !== false && !row.deletedAt && !['archived','inactive','폐기'].includes(row.status);
export const teamName = (r: Row) => text(r.name) || r.id;
export function choices(rows:Row[], label:(r:Row)=>string=teamName):Choice[] {
  return rows.map(r=>({id:r.id,label:label(r)||r.id})).sort((a,b)=>a.label.localeCompare(b.label,'ko'));
}
export const statusOf = (v:unknown) => text(v).toUpperCase();
export const tenantName = (v:unknown) => v==='cheongyeon' ? '청연' : v==='dawon' ? '다원' : reject('invalid-argument','사업자를 선택해 주세요.');
