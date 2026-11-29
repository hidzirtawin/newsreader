/**
 * Piper browser voice.
 *
 * Models and the WASM runtime are loaded on demand from public CDNs and
 * cached by the browser (OPFS / HTTP cache) after the first use. Nothing is
 * bundled into the static app, so the edition stays small.
 */

const PIPER_CDN = 'https://cdn.jsdelivr.net/npm/@jtsage/piper-tts-web@1.2.0/+esm';
const ZH_VOICE = 'zh_CN-huayan-medium';
const ZH_VOICE_FAST = 'zh_CN-huayan-x_low';

export const PIPER_VOICES = [
  { id: 'en_US-hfc_female-medium', label: 'American female' },
  { id: 'en_US-hfc_male-medium', label: 'American male' },
  { id: 'en_US-amy-low', label: 'American female · fast' },
  { id: 'en_US-ryan-low', label: 'American male · fast' },
  { id: 'en_GB-jenny_dioco-medium', label: 'British female' },
  { id: 'en_GB-alan-medium', label: 'British male' },
  { id: 'en_GB-northern_english_male-medium', label: 'British male (northern)' },
  { id: 'en_GB-southern_english_female-low', label: 'British female · fast' },
];

export function defaultPiperVoice() {
  try {
    const mobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
      || window.matchMedia?.('(pointer: coarse)').matches;
    return mobile ? 'en_US-amy-low' : 'en_US-hfc_female-medium';
  } catch {
    return 'en_US-hfc_female-medium';
  }
}

let modulePromise = null;
let moduleRef = null;
let session = null;
let sessionVoice = '';
let sessionPromise = null;
let inferenceChain = Promise.resolve();
let statusHandler = null;

export function setPiperStatusHandler(handler) {
  statusHandler = typeof handler === 'function' ? handler : null;
}

function status(message) {
  try { statusHandler?.(message); } catch { /* optional */ }
}

export function piperVoiceFor(lang, voiceId = '') {
  if (/^zh/i.test(lang || '')) {
    try {
      const mobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      if (mobile) return ZH_VOICE_FAST;
    } catch { /* use the medium model */ }
    return ZH_VOICE;
  }
  if (/^en/i.test(lang || '')) {
    return PIPER_VOICES.some((voice) => voice.id === voiceId) ? voiceId : PIPER_VOICES[0].id;
  }
  return '';
}

export function piperSupports(lang) {
  return Boolean(piperVoiceFor(lang));
}

async function getModule() {
  if (!modulePromise) {
    modulePromise = import(PIPER_CDN).then((module) => {
      moduleRef = module;
      return module;
    }).catch((error) => {
      modulePromise = null;
      throw error;
    });
  }
  return modulePromise;
}

export function releasePiper() {
  try {
    if (moduleRef?.TtsSession) moduleRef.TtsSession._instance = null;
  } catch { /* optional */ }
  session = null;
  sessionVoice = '';
  sessionPromise = null;
}

async function getSession(voice) {
  if (!voice) throw new Error('No Piper voice selected');
  if (session && sessionVoice === voice) return session;
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    const tts = await getModule();
    // The library keeps one singleton session per page. Reset it when the
    // article language changes so the matching model is actually loaded.
    if (tts.TtsSession?._instance) tts.TtsSession._instance = null;
    status('Loading Piper voice');
    session = await tts.TtsSession.create({
      voiceId: voice,
      logger: (message) => status(message),
    });
    sessionVoice = voice;
    return session;
  })().finally(() => {
    sessionPromise = null;
  });
  return sessionPromise;
}

export async function warmPiper(lang, voiceId = '') {
  try {
    await getSession(piperVoiceFor(lang, voiceId));
    return true;
  } catch {
    return false;
  }
}

export async function piperWav(text, voice) {
  const clean = String(text || '').trim();
  if (!clean) throw new Error('Nothing to read');
  // Piper uses one ONNX session; run one inference at a time so playback
  // prefetching cannot collide with the current sentence.
  const run = inferenceChain.then(async () => {
    const voiceSession = await getSession(voice);
    status('Synthesising');
    return voiceSession.predict(clean);
  });
  inferenceChain = run.catch(() => {});
  return run;
}
