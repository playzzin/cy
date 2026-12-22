import { defaultToastSettings, getToastSettings, ToastKind, ToastSettings, ToastSound } from '../types/toastSettings';
import { getFriendlyErrorMessage, isDeadlineExceededError } from './firebaseError';

export interface ToastOptions {
    action?: { label: string; run: () => void | Promise<void> };
    group?: string;
    progress?: number;
}
export interface ToastEntry extends ToastOptions {
    id: number;
    kind: ToastKind;
    text: string;
    count: number;
    revision: number;
    updated: number;
}

let audio: AudioContext | undefined;
const notes = { pop: [540], ding: [880], chime: [660, 990] };
export function playToastSound(sound: ToastSound) {
    if (sound === 'none' || typeof AudioContext === 'undefined') return;
    // Local tones only. Browser autoplay policies must never interrupt a save.
    try {
        const context = audio ?? (audio = new AudioContext());
        if (context.state === 'suspended') void context.resume().catch(() => undefined);
        notes[sound].forEach((frequency, index) => {
            const start = context.currentTime + index * 0.105;
            const end = start + (sound === 'pop' ? 0.09 : 0.22);
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.frequency.value = frequency;
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.075, start + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.0001, end);
            oscillator.connect(gain).connect(context.destination);
            oscillator.start(start);
            oscillator.stop(end);
        });
    } catch { /* Audio output is optional. */ }
}

const listeners = new Set<() => void>();
let settings = defaultToastSettings;
let entries: ToastEntry[] = [];
let sequence = 0;
let session = 0;
function publish(next: ToastEntry[]) {
    entries = next;
    listeners.forEach(listener => listener());
}

export const toastStore = {
    get: () => entries,
    subscribe(listener: () => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
    preferences: (): ToastSettings => settings,
    configure(value: unknown) {
        settings = getToastSettings(value);
        publish([...entries]);
    },
    close(id: number) {
        publish(entries.filter(entry => entry.id !== id));
    },
    closeGroup(group: string) {
        if (entries.some(entry => entry.group === group)) publish(entries.filter(entry => entry.group !== group));
    },
    reset() {
        session++;
        settings = defaultToastSettings;
        publish([]);
    }
};

function notify(kind: ToastKind, message: string, options: ToastOptions = {}, id?: number) {
    const text = message.trim().replace(/^(✔|🗑|❌)\s*/, '');
    if (!text) return;
    const now = Date.now();
    const duplicate = !options.action && id === undefined && entries.find(item =>
        item.kind === kind && !item.action && item.group === options.group &&
        item.text === text && now - item.updated < 1200);
    const previous = duplicate || entries.find(item => item.id === id);
    const next: ToastEntry = {
        ...options, id: previous?.id ?? id ?? ++sequence, kind, text, updated: now,
        count: duplicate ? duplicate.count + 1 : 1,
        revision: previous ? previous.revision + 1 : 0
    };
    if (!duplicate && previous?.kind !== kind) playToastSound(settings[kind].sound);
    publish([next, ...entries.filter(entry => entry.id !== next.id)]);
}

export type ResultKind = Exclude<ToastKind, 'progress'>;
function begin(text: string, delay = 0) {
    const id = ++sequence;
    const startedIn = session;
    let finished = false;
    let latest: { message: string; progress?: number } = { message: text };
    const show = () => {
        if (!finished && startedIn === session) notify('progress', latest.message, { progress: latest.progress }, id);
    };
    const timer = delay ? setTimeout(show, delay) : undefined;
    if (!delay) show();
    return {
        update(message: string, progress?: number) {
            latest = { message, progress };
            if (entries.some(entry => entry.id === id)) show();
        },
        finish(kind: ResultKind, message: string, options?: ToastOptions) {
            if (finished || startedIn !== session) return;
            finished = true;
            clearTimeout(timer);
            // Fast inline edits never showed a progress card and can share a counter.
            notify(kind, message, options, entries.some(entry => entry.id === id) ? id : undefined);
        },
        dismiss() {
            clearTimeout(timer);
            finished = true;
            toastStore.close(id);
        }
    };
}

export const notice = {
    begin,
    success: (message: string, options?: ToastOptions) => notify('success', message, options),
    info: (message: string, options?: ToastOptions) => notify('info', message, options),
    warning: (message: string, options?: ToastOptions) => notify('warning', message, options),
    error: (message: string, options?: ToastOptions) => notify(
        isDeadlineExceededError(message) ? 'info' : 'error', getFriendlyErrorMessage(message, message), options
    )
};
