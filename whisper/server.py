"""Internal-only CPU transcription. No audio files, transcripts or requests logged."""
import json
import os
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import numpy as np
from faster_whisper import WhisperModel

model = WhisperModel(os.getenv("WHISPER_MODEL", "base"), device="cpu", compute_type="int8",
                     cpu_threads=int(os.getenv("WHISPER_THREADS", "2")), download_root="/models")
capacity = threading.Semaphore(1)
MAX_BYTES = 10 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def reply(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(200 if self.path == "/health" else 404, {"ready": self.path == "/health"})

    def do_POST(self):
        if self.path != "/transcribe":
            self.reply(404, {}); return
        if not capacity.acquire(blocking=False):
            self.reply(429, {}); return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BYTES:
                self.reply(413, {}); return
            self.connection.settimeout(15)
            audio = self.rfile.read(length)
            if len(audio) != length:
                self.reply(400, {}); return
            # Decode at most 121 seconds, bounded PCM output, without temporary files.
            decoded = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-t", "121",
                                      "-f", "s16le", "-ac", "1", "-ar", "16000", "pipe:1"],
                                     input=audio, capture_output=True, timeout=20, check=True)
            if not decoded.stdout or len(decoded.stdout) > 120 * 16000 * 2:
                self.reply(400, {}); return
            samples = np.frombuffer(decoded.stdout, np.int16).astype(np.float32) / 32768
            segments, _info = model.transcribe(samples, beam_size=1, vad_filter=True, condition_on_previous_text=False)
            self.reply(200, {"text": " ".join(segment.text.strip() for segment in segments).strip()})
        except (ValueError, subprocess.SubprocessError):
            self.reply(400, {})
        except Exception:
            self.reply(503, {})
        finally:
            capacity.release()


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
