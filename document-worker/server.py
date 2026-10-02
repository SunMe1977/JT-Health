"""Internal PDF/OCR endpoint. No document logging or permanent files."""
import hmac
import json
import os
import signal
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = os.environ.get('DOCUMENT_WORKER_KEY', '')
CAPACITY = threading.BoundedSemaphore(1)
MAX_BYTES = 8 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def reply(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(200 if self.path == '/health' else 404, {'ready': len(KEY) >= 32})

    def do_POST(self):
        if self.path != '/extract':
            self.reply(404, {}); return
        if len(KEY) < 32 or not hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + KEY):
            self.reply(401, {}); return
        if not CAPACITY.acquire(blocking=False):
            self.reply(429, {'message': 'Dokumentverarbeitung belegt'}); return
        try:
            self.connection.settimeout(15)
            length = int(self.headers.get('Content-Length', '0'))
            if self.headers.get('Transfer-Encoding') or not 0 < length <= MAX_BYTES:
                self.reply(413, {}); return
            data = self.rfile.read(length)
            if len(data) != length or not data.startswith(b'%PDF-'):
                self.reply(400, {}); return
            process = subprocess.Popen([sys.executable, '/app/extract.py'], stdin=subprocess.PIPE,
                                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True,
                                       env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'OMP_THREAD_LIMIT': '1', 'LANG': 'C.UTF-8'})
            try:
                output, _ = process.communicate(data, timeout=60)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.communicate()
                self.reply(422, {'message': 'Zeitlimit der Dokumentverarbeitung erreicht'}); return
            if process.returncode != 0 or len(output) > 400000:
                self.reply(422, {'message': 'PDF unlesbar, verschlüsselt oder außerhalb der Schutzgrenzen'}); return
            self.reply(200, json.loads(output))
        except (ValueError, OSError, subprocess.SubprocessError):
            self.reply(400, {'message': 'Dokument konnte nicht verarbeitet werden'})
        finally:
            CAPACITY.release()


if __name__ == '__main__':
    if len(KEY) < 32:
        raise SystemExit('DOCUMENT_WORKER_KEY with at least 32 characters is required')
    ThreadingHTTPServer(('0.0.0.0', 8080), Handler).serve_forever()
