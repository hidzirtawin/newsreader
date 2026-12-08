/**
 * Piper inference worker.
 *
 * The neural voice loads a large ONNX model and runs phonemisation plus
 * synthesis. Keeping that work off the window thread means scrolling, taps
 * and the reader stay responsive, and a failed run can be terminated without
 * taking the whole page with it.
 *
 * Adapted from the on-device speech pattern FreeReader uses: model work in a
 * dedicated worker, sequential requests, and audio handed back as a buffer.
 */

const PIPER_CDN = 'https://cdn.jsdelivr.net/npm/@jtsage/piper-tts-web@1.2.0/+esm';

let session = null;
let sessionVoice = '';
let sessionPromise = null;
let chain = Promise.resolve();

function status(message) {
  try { self.postMessage({ type: 'status', message }); } catch { /* optional */ }
}

async function getSession(voice) {
  if (!voice) throw new Error('No Piper voice selected');
  if (session && sessionVoice === voice) return session;
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    const tts = await import(PIPER_CDN);
    // Reset the library singleton when the language changes so the matching
    // model is actually loaded instead of reusing the previous voice.
    try { if (tts.TtsSession?._instance) tts.TtsSession._instance = null; } catch { /* optional */ }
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

async function run(request) {
  if (request.type === 'release') {
    session = null;
    sessionVoice = '';
    sessionPromise = null;
    return null;
  }
  if (request.type === 'warm') {
    await getSession(request.voice);
    return null;
  }
  if (request.type === 'synthesize') {
    const voiceSession = await getSession(request.voice);
    status('Synthesising');
    const blob = await voiceSession.predict(String(request.text || '').trim());
    if (!(blob instanceof Blob)) throw new Error('Piper returned no audio');
    return blob.arrayBuffer();
  }
  throw new Error('Unknown Piper request');
}

self.onmessage = (event) => {
  const request = event.data || {};
  if (!request.id) return;
  const task = chain.then(() => run(request));
  chain = task.catch(() => {});
  task.then(
    (buffer) => {
      if (buffer) self.postMessage({ id: request.id, ok: true, buffer }, [buffer]);
      else self.postMessage({ id: request.id, ok: true });
    },
    (error) => self.postMessage({ id: request.id, ok: false, error: String(error?.message || error || 'Piper failed') }),
  );
};
