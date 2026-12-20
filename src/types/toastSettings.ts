import { z } from 'zod';

export const toastPositions = {
    'top-left': '왼쪽 위', 'top-center': '가운데 위', 'top-right': '오른쪽 위',
    'bottom-left': '왼쪽 아래', 'bottom-center': '가운데 아래', 'bottom-right': '오른쪽 아래'
} as const;
export const toastSounds = { none: '소리 끔', pop: '톡', ding: '딩', chime: '차임' } as const;
export const toastLabels = {
    success: '저장·등록', info: '변경·안내', warning: '삭제·주의', error: '오류', progress: '처리 중'
} as const;
export type ToastKind = keyof typeof toastLabels;
export type ToastSound = keyof typeof toastSounds;
export type ToastPosition = keyof typeof toastPositions;
export const toastKinds = Object.keys(toastLabels) as ToastKind[];

const position = z.enum(['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']);
const appearance = (color: string, seconds: number) => z.object({
    color: z.string().regex(/^#[\da-f]{6}$/i).catch(color),
    seconds: z.number().int().min(0).max(30).catch(seconds),
    sound: z.enum(['none', 'pop', 'ding', 'chime']).catch('none')
}).default({ color, seconds, sound: 'none' });

// Invalid or incomplete preferences must never prevent a menu from loading.
export const toastSettingsSchema = z.object({
    desktop: position.catch('bottom-right'),
    mobile: position.catch('top-center'),
    success: appearance('#059669', 2),
    info: appearance('#2563eb', 2),
    warning: appearance('#d97706', 4),
    error: appearance('#dc2626', 0),
    progress: appearance('#7c3aed', 0)
});
export type ToastSettings = z.infer<typeof toastSettingsSchema>;
export const defaultToastSettings = toastSettingsSchema.parse({});
export function getToastSettings(input: unknown): ToastSettings {
    const parsed = toastSettingsSchema.safeParse(input);
    return parsed.success ? parsed.data : defaultToastSettings;
}
