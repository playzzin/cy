import * as admin from 'firebase-admin';
import {lab} from './store';
import {practice,teams} from './model';

export async function seedMemos(){
  const db=lab();
  const stamp=admin.firestore.FieldValue.serverTimestamp();
  const rows:[string,FirebaseFirestore.DocumentData][]=teams.map(t=>['teams/'+t.id,{name:t.name,companyId:'home',practice,status:'active'}]);
  const memo=(month:string,n:number)=>'daily_advance_statement_memos/'+month+'/teams/'+teams[n-1].id;
  rows.push(
    [memo('2026-11',1),{memo:'11월 현장별 내역 대조 완료',updatedAt:stamp}],
    [memo('2026-12',1),{memo:'12월 대납 청구서\n식대 증빙은 월말에 함께 확인',updatedAt:stamp}],
    [memo('2026-12',1)+'/workers/SM-W1',{memo:'가상 작업자 개별 안내',updatedAt:stamp}],
    [memo('2026-12',2),{memo:'2팀 교통비 증빙 확인',updatedAt:stamp}],
    [memo('2026-12',3),{memo:'',updatedAt:stamp}],
    [memo('2027-01',1)+'/workers/SM-W1',{memo:'가상 1월 작업자 메모',updatedAt:stamp}],
    ['system_configs/team_settlement_2026-12__SM-T1',{data:{memo:'가상 팀 정산 메모',isConfirmed:true}}],
  );
  return admin.firestore().runTransaction(async tx=>{
    const old=await tx.getAll(...rows.map(([path])=>admin.firestore().doc(db.path+'/'+path)));
    let count=0;
    old.forEach((d,i)=>{if(!d.exists){tx.create(d.ref,rows[i][1]);count++;}});
    return count;
  });
}
