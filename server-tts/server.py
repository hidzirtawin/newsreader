#!/usr/bin/env python3
"""
Newsreader speech service.

Runs Piper on the same VPS that serves holyquran.stream, so phones never
download or execute a speech model. The app asks the Newsreader Cloudflare
Worker for /tts; the Worker adds the shared secret and forwards here.

The service fails closed: with no TTS_KEY in the environment it returns 503
for every synthesis request. Only Cloudflare's network can reach the port.
"""

from __future__ import annotations

import hashlib
import html
import io
import json
import os
import re
import subprocess
import threading
import time
import wave

import numpy as np
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from piper_tts import PiperVoice
from piper_tts.config import SynthesisConfig

PORT = int(os.environ.get("PORT", "8081"))
TTS_KEY = os.environ.get("TTS_KEY", "")
ROOT = Path(__file__).resolve().parent
CACHE_DIR = Path(os.environ.get("CACHE_DIR", str(ROOT / "cache")))
MAX_TEXT = 1200
MAX_CACHE_BYTES = 512 * 1024 * 1024

VOICES = {
    "en_US-amy-low": ROOT / "en_US-amy-low.onnx",
    "en_US-hfc_female-medium": ROOT / "en_US-hfc_female-medium.onnx",
    "en_US-libritts_r-medium": ROOT / "en_US-libritts_r-medium.onnx",
    "en_US-libritts-high": ROOT / "en_US-libritts-high.onnx",
    "id_ID-news_tts-medium": ROOT / "id_ID-news_tts-medium.onnx",
    "zh_CN-huayan-x_low": ROOT / "zh_CN-huayan-x_low.onnx",
    "zh_CN-huayan-medium": ROOT / "zh_CN-huayan-medium.onnx",
}
DEFAULT_VOICE = "en_US-amy-low"

KOKORO_VOICES = {
    "en_US-kokoro-heart": "af_heart",
    "en_US-kokoro-michael": "am_michael",
    "en_GB-kokoro-emma": "bf_emma",
    "en_GB-kokoro-george": "bm_george",
}
SUPERTONIC_VOICES = {
    "en_US-supertonic-f1": ("en", "F1"),
    "en_US-supertonic-f2": ("en", "F2"),
    "en_US-supertonic-m1": ("en", "M1"),
    "en_US-supertonic-m2": ("en", "M2"),
    "id_ID-supertonic-f1": ("id", "F1"),
}
KOKORO_MODEL = ROOT / "kokoro" / "kokoro-v1.0.int8.onnx"
KOKORO_VOICES_FILE = ROOT / "kokoro" / "voices-v1.0.bin"

_voices: dict[str, PiperVoice] = {}
_locks: dict[str, threading.Lock] = {}
_last_used: dict[str, float] = {}
_voice_lock = threading.Lock()
_kokoro_model = None
_kokoro_lock = threading.Lock()
_supertonic_model = None
_supertonic_lock = threading.Lock()
_synth_slots = threading.BoundedSemaphore(2)
IDLE_UNLOAD_SECONDS = 15 * 60


def log(message: str) -> None:
    print(message, flush=True)


def voice_for(name: str):
    name = name if name in VOICES and VOICES[name].exists() else DEFAULT_VOICE
    with _voice_lock:
        if name not in _voices:
            log(f"loading voice {name}")
            _voices[name] = PiperVoice.load(str(VOICES[name]))
            _locks[name] = threading.Lock()
        _last_used[name] = time.time()
        return name, _voices[name], _locks[name]


def supertonic_for():
    global _supertonic_model
    with _supertonic_lock:
        if _supertonic_model is None:
            from supertonic import TTS
            log("loading Supertonic voice model")
            _supertonic_model = TTS(auto_download=True)
        return _supertonic_model


def supertonic_wav(voice_name: str, text: str) -> bytes:
    model = supertonic_for()
    lang, voice = SUPERTONIC_VOICES[voice_name]
    style = model.get_voice_style(voice_name=voice)
    samples, _duration = model.synthesize(
        text,
        voice_style=style,
        total_steps=10,
        speed=1.0,
        max_chunk_length=300,
        silence_duration=0.2,
        lang=lang,
    )
    pcm = np.asarray(samples).reshape(-1)
    pcm = (pcm * 32767).clip(-32768, 32767).astype("int16")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(int(model.sample_rate))
        wav.writeframes(pcm.tobytes())
    return buffer.getvalue()


def kokoro_for():
    global _kokoro_model
    with _kokoro_lock:
        if _kokoro_model is None:
            from kokoro_onnx import Kokoro
            log("loading Kokoro voice model")
            _kokoro_model = Kokoro(str(KOKORO_MODEL), str(KOKORO_VOICES_FILE))
        return _kokoro_model


def kokoro_wav(voice_name: str, text: str) -> bytes:
    model = kokoro_for()
    samples, sample_rate = model.create(
        text,
        voice=KOKORO_VOICES[voice_name],
        speed=1.0,
        lang="en-us" if "_US-" in voice_name else "en-gb",
    )
    pcm = (samples * 32767).clip(-32768, 32767).astype("int16")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(int(sample_rate))
        wav.writeframes(pcm.tobytes())
    return buffer.getvalue()


def normalize_for_speech(text: str) -> str:
    """Turn newsroom shorthand into words the voice can pronounce cleanly."""
    value = html.unescape(str(text or ""))
    value = re.sub(r"https?://\S+|www\.\S+", " ", value, flags=re.I)
    value = re.sub(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b", " ", value)
    value = value.replace("&", " and ")
    value = re.sub(r"\*\*|__|`+|^#{1,6}\s*", " ", value, flags=re.M)
    value = re.sub(r"\bDr\.?\s+", "Doctor ", value, flags=re.I)
    value = re.sub(r"\bMr\.?\s+", "Mister ", value, flags=re.I)
    value = re.sub(r"\bMrs\.?\s+", "Missus ", value, flags=re.I)
    value = re.sub(r"\bMs\.?\s+", "Miss ", value, flags=re.I)
    value = re.sub(r"\bvs\.?\s+", "versus ", value, flags=re.I)
    value = re.sub(r"\betc\.", "et cetera", value, flags=re.I)
    value = re.sub(r"\be\.g\.", "for example", value, flags=re.I)
    value = re.sub(r"\bi\.e\.", "that is", value, flags=re.I)
    value = re.sub(r"\bNo\.\s*(?=\d)", "number ", value, flags=re.I)
    value = re.sub(r"(?:RM|MYR)\s*([\d,.]+)", r"\1 ringgit", value, flags=re.I)
    value = re.sub(r"\$\s*([\d,.]+)", r"\1 dollars", value)
    value = re.sub(r"£\s*([\d,.]+)", r"\1 pounds", value)
    value = re.sub(r"€\s*([\d,.]+)", r"\1 euros", value)
    value = re.sub(r"(\d)\s*%", r"\1 percent", value)
    return re.sub(r"\s+", " ", value).strip()


def wav_bytes(voice: PiperVoice, text: str, rate: float, speaker: int | None = None) -> bytes:
    available = getattr(voice.config, "num_speakers", 1) or 1
    if speaker is None or not 0 <= speaker < available:
        speaker = None
    config = SynthesisConfig(
        speaker_id=speaker,
        length_scale=max(0.35, min(3.0, 1.0 / max(0.5, min(3.0, rate)))),
        sentence_silence=0.15,
    )
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        voice.synthesize_wav(text, wav, syn_config=config)
    return buffer.getvalue()


def mp3_bytes(wav: bytes) -> bytes:
    result = subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-f", "wav", "-i", "pipe:0",
            "-codec:a", "libmp3lame", "-b:a", "96k", "-ac", "1", "-ar", "22050",
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-f", "mp3", "pipe:1",
        ],
        input=wav,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=60,
        check=True,
    )
    return result.stdout


def cache_path(key: str) -> Path:
    return CACHE_DIR / key[:2] / f"{key}.mp3"


def unload_idle_voices() -> None:
    """Release voices that have not been used recently.

    The VPS is shared with the live Quran recogniser, so holding every voice
    loaded forever would risk memory pressure. A voice that is currently
    synthesising holds its lock, so it is never unloaded mid-request.
    """
    while True:
        time.sleep(60)
        now = time.time()
        for name in list(_last_used):
            if now - _last_used.get(name, now) < IDLE_UNLOAD_SECONDS:
                continue
            with _voice_lock:
                lock = _locks.get(name)
                if lock is None or not lock.acquire(blocking=False):
                    continue
                try:
                    if now - _last_used.get(name, now) >= IDLE_UNLOAD_SECONDS:
                        _voices.pop(name, None)
                        _locks.pop(name, None)
                        _last_used.pop(name, None)
                        log(f"unloaded idle voice {name}")
                finally:
                    lock.release()


def trim_cache() -> None:
    try:
        files = sorted(CACHE_DIR.rglob("*.mp3"), key=lambda item: item.stat().st_mtime)
        total = sum(item.stat().st_size for item in files)
        for item in files:
            if total <= MAX_CACHE_BYTES:
                break
            total -= item.stat().st_size
            item.unlink(missing_ok=True)
    except OSError:
        pass


def synthesize(text: str, voice_name: str, rate: float, speaker: int | None = None) -> bytes:
    key = hashlib.sha256(f"{voice_name}|{rate:.3f}|{speaker}|{text}".encode("utf-8")).hexdigest()
    target = cache_path(key)
    try:
        if target.is_file():
            return target.read_bytes()
    except OSError:
        pass

    if voice_name in SUPERTONIC_VOICES:
        audio = mp3_bytes(supertonic_wav(voice_name, text))
    elif voice_name in KOKORO_VOICES:
        audio = mp3_bytes(kokoro_wav(voice_name, text))
    else:
        name, voice, lock = voice_for(voice_name)
        with lock:
            audio = mp3_bytes(wav_bytes(voice, text, rate, speaker))
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(audio)
        trim_cache()
    except OSError:
        pass
    return audio


class Handler(BaseHTTPRequestHandler):
    server_version = "NewsreaderTTS/1.0"

    def log_message(self, fmt: str, *args) -> None:
        log(f"{self.address_string()} {fmt % args}")

    def cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "X-TTS-KEY, Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")

    def reply(self, status: int, body: bytes = b"", content_type: str = "application/json", extra: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.cors()
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD" and body:
            self.wfile.write(body)

    def json(self, status: int, payload: dict) -> None:
        self.reply(status, json.dumps(payload).encode("utf-8"))

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:
        self.do_GET(head_only=True)

    def do_GET(self, head_only: bool = False) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self.json(200, {"ok": True, "voices": [name for name, path in VOICES.items() if path.exists()] + [name for name in KOKORO_VOICES if KOKORO_MODEL.exists()] + list(SUPERTONIC_VOICES)})
            return
        if parsed.path != "/tts":
            self.json(404, {"ok": False, "error": "not-found"})
            return
        if not TTS_KEY or self.headers.get("X-TTS-KEY", "") != TTS_KEY:
            self.json(403, {"ok": False, "error": "forbidden"})
            return

        query = parse_qs(parsed.query)
        text = re.sub(r"\s+", " ", (query.get("text") or [""])[0]).strip()
        text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
        if not text or len(text) > MAX_TEXT:
            self.json(400, {"ok": False, "error": "invalid-text"})
            return
        voice = (query.get("voice") or [DEFAULT_VOICE])[0]
        try:
            rate = max(0.5, min(3.0, float((query.get("rate") or ["1"])[0])))
        except ValueError:
            rate = 1.0
        try:
            speaker = int((query.get("speaker") or [""])[0])
        except ValueError:
            speaker = None

        text = normalize_for_speech(text)
        if not text:
            self.json(400, {"ok": False, "error": "empty-text"})
            return

        if not _synth_slots.acquire(timeout=25):
            self.json(503, {"ok": False, "error": "busy"})
            return
        try:
            try:
                audio = synthesize(text, voice, rate, speaker)
            except Exception as error:  # noqa: BLE001 - report and keep serving
                log(f"synthesis failed: {error}")
                self.json(502, {"ok": False, "error": "synthesis-failed"})
                return
        finally:
            _synth_slots.release()

        start, end = 0, len(audio) - 1
        status = 200
        range_header = self.headers.get("Range", "")
        if range_header.startswith("bytes="):
            try:
                first, last = range_header[6:].split("-", 1)
                if first:
                    start = int(first)
                    end = int(last) if last else end
                elif last:
                    start = max(0, len(audio) - int(last))
                start = max(0, min(start, len(audio) - 1))
                end = max(start, min(end, len(audio) - 1))
                status = 206
            except ValueError:
                start, end, status = 0, len(audio) - 1, 200

        chunk = audio[start:end + 1]
        self.send_response(status)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(chunk)))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "public, max-age=86400")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{len(audio)}")
        self.cors()
        self.end_headers()
        if not head_only:
            self.wfile.write(chunk)


def main() -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if not TTS_KEY:
        log("WARNING: TTS_KEY is unset; every /tts request will be refused")
    threading.Thread(target=unload_idle_voices, daemon=True).start()
    log(f"listening on :{PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
