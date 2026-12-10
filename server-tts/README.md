# Newsreader speech service

Server-side Piper TTS for the Tawin Newsreader PWA.

The phone never downloads or runs a speech model. It asks the Newsreader
Cloudflare Worker for a chunk; the Worker adds the shared secret and forwards
the request to this service on the holyquran.stream VPS. Piper synthesises the
chunk, ffmpeg encodes a 64 kbps mono MP3, and the result is cached on disk.

This is the same pattern used by holyquran.stream: a small Node/Python service
on the VPS, reachable only through Cloudflare, with a Worker holding the key.

## Layout on the server

```text
/opt/newsreader-tts/
  .venv/                  Python 3.12 + piper-tts
  server.py
  en_US-amy-low.onnx
  en_US-amy-low.onnx.json
  en_US-hfc_female-medium.onnx(.json)
  en_US-libritts_r-medium.onnx(.json)
  en_US-libritts-high.onnx(.json)
  id_ID-news_tts-medium.onnx(.json)
  (Kecil Malay models are cached by Hugging Face, about 8.5 MB each)
  zh_CN-huayan-x_low.onnx(.json)
  zh_CN-huayan-medium.onnx(.json)
  cache/                  generated MP3s, capped at 512 MB
```

The service listens on `127.0.0.1:8081`/`0.0.0.0:8081`; UFW allows only
Cloudflare's ranges, exactly like port 8080 for the live verse service.

## Install

On the VPS:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
export PATH=/root/.local/bin:$PATH
uv python install 3.12
mkdir -p /opt/newsreader-tts && cd /opt/newsreader-tts
uv venv .venv --python 3.12
. .venv/bin/activate
uv pip install piper-tts huggingface_hub soundfile
uv pip install https://huggingface.co/Suarify/kecil-tts-yati-v0.5.0/resolve/main/dist/kecil_tts-0.5.0-py3-none-any.whl
python -m piper_tts.download_voices \
  en_US-amy-low en_US-hfc_female-medium \
  en_US-libritts_r-medium en_US-libritts-high \
  id_ID-news_tts-medium \
  zh_CN-huayan-x_low zh_CN-huayan-medium
```

Copy `server.py`, write `/etc/newsreader-tts.env`:

```ini
TTS_KEY=<random hex, also stored as the Worker secret>
```

```bash
chmod 600 /etc/newsreader-tts.env
systemctl enable --now newsreader-tts
```

Open 8081 to Cloudflare only:

```bash
for ip in $(curl -s https://www.cloudflare.com/ips-v4); do
  ufw allow from "$ip" to any port 8081
done
for ip in $(curl -s https://www.cloudflare.com/ips-v6); do
  ufw allow from "$ip" to any port 8081
done
```

## Worker

`worker/index.js` exposes `GET /tts?text=...&voice=...&rate=...`, adds
`X-TTS-KEY` from the `TTS_KEY` secret, and streams the MP3 back. The browser
never sees the key. Deploy the Worker after setting the secret:

```bash
cd worker
npx wrangler secret put TTS_KEY
npx wrangler deploy
```

## API

```http
GET /health
-> {"ok":true,"voices":["en_US-amy-low", ...]}

GET /tts?text=Hello&voice=en_US-amy-low&rate=1
X-TTS-KEY: <secret>
-> audio/mpeg, supports Range requests
```

Text is capped at 1,200 characters. The app sends one narration chunk at a
time (280 characters on phones, 400 on desktop). Identical chunks are served
from the disk cache. `en_US-libritts_r-medium` is the audiobook voice;
`speaker=0..903` selects one of its 904 LibriVox speakers.
`en_US-libritts-high` is a larger studio voice that is slower to generate.
`ms_MY-kecil-yati` and `ms_MY-kecil-firdaus` are tiny Malay voices; the app
routes Bahasa Malaysia/Singapore text to Yati automatically and Indonesian
text to `id_ID-news_tts-medium`.


## Rotating the key

```bash
KEY=$(openssl rand -hex 24)
printf 'TTS_KEY=%s\n' "$KEY" > /etc/newsreader-tts.env
systemctl restart newsreader-tts
printf '%s' "$KEY" | npx wrangler secret put TTS_KEY --cwd worker
npx wrangler deploy --cwd worker
```

## Voice credits

- Piper voices: Rhasspy/Piper and the individual voice donors.
- `ms_MY-kecil-yati` and `ms_MY-kecil-firdaus`: Kecil-TTS by Suarify, CC BY 4.0.
  These are synthetic voices; disclose synthetic speech where required.
