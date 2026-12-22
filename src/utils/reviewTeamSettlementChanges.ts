import Swal from 'sweetalert2';

export const reviewTeamSettlementChanges = async (
  changes: string[],
  isCurrent: () => boolean
): Promise<boolean> => {
  if (!isCurrent()) return false;
  if (changes.length === 0) return true;

  const result = await Swal.fire({
    title: '자동집계 금액이 변경됐습니다',
    text: [...changes, '변경된 금액으로 확정하시겠습니까?'].join('\n'),
    icon: 'warning',
    showCancelButton: true,
    focusCancel: true,
    confirmButtonText: '변경 금액으로 확정',
    cancelButtonText: '취소'
  });
  return result.isConfirmed && isCurrent();
};
