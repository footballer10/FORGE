import { buildBellWav } from '../../domain/restAudio';

/**
 * In-app rest bell. Nothing plays during a rest and nothing plays when the app opens: the bell is one
 * short sound at the moment the rest ends, played through Web Audio with the iPhone audio session set to
 * "transient" (other audio ducks for the ding, then carries on; it is never paused or taken over).
 *
 * Web pages cannot make sound while the phone is locked or another app is in front. That case is covered
 * by lock-screen alerts (Web Push): the iPhone notification sound plays over music without stopping it.
 */

export type RestAlert = 'off' | 'mix';
const KEY = 'forge.restAlert';

export const REST_ALERT_LABELS: Record<RestAlert, string> = {
  off: 'Off',
  mix: 'Ding when the rest ends (over your music)',
};

export function getRestAlert(): RestAlert {
  try {
    return localStorage.getItem(KEY) === 'off' ? 'off' : 'mix'; // the old 'priority' mode is now 'mix'
  } catch {
    return 'mix';
  }
}

export function setRestAlert(v: RestAlert): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* storage unavailable: setting lasts for this session only */
  }
}

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

/** Short sound that ducks other audio instead of interrupting it (Safari 16.4+; ignored elsewhere). */
function setTransientSession(): void {
  try {
    const s = (navigator as AudioSessionNav).audioSession;
    if (s && s.type !== 'transient') s.type = 'transient';
  } catch {
    /* not supported: the browser default applies */
  }
}

let ctx: AudioContext | null = null;
let bell: AudioBuffer | null = null;
let preparing: Promise<void> | null = null;

/**
 * Call from a tap handler (iOS only allows audio set up from a tap). Makes the audio context and decodes
 * the bell, then suspends the context so nothing holds the phone's audio. Plays no sound.
 */
export function unlockRestAudio(): Promise<void> {
  if (preparing) return preparing;
  const AC = typeof window !== 'undefined' ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
  if (!AC) return Promise.resolve();
  preparing = (async () => {
    setTransientSession();
    ctx = new AC();
    const bytes = buildBellWav();
    bell = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    await ctx.resume().catch(() => undefined); // counts as the tap-started resume iOS asks for
    await ctx.suspend().catch(() => undefined);
  })().catch(() => {
    preparing = null; // try again on the next tap
  });
  return preparing;
}

/** Ring the bell now, if the app is on screen and the sound is on. */
export async function ringRestBell(): Promise<void> {
  if (getRestAlert() === 'off' || typeof document === 'undefined' || document.visibilityState !== 'visible') return;
  if (!ctx || !bell) return;
  try {
    setTransientSession();
    await ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = bell;
    src.connect(ctx.destination);
    src.onended = () => void ctx?.suspend().catch(() => undefined);
    src.start();
  } catch {
    /* nothing more to try */
  }
}

/** Settings "Test": ring after a short delay (keep Forge open). */
export function testRestAudio(delaySec = 3): void {
  void unlockRestAudio().then(() => setTimeout(() => void ringRestBell(), delaySec * 1000));
}
