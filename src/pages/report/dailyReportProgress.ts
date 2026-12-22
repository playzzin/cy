import { notice } from '../../utils/toast';

// Only a submitted transaction is pending. The caller owns its one final message.
export async function withReportProgress<T>(message: string, submit: () => Promise<T>): Promise<T> {
    const pending = notice.begin(message, 300);
    try {
        return await submit();
    } finally {
        pending.dismiss();
    }
}
