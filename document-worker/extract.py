"""One isolated extraction process per document. No networking, scripts or external links."""
import hashlib
import json
import math
import resource
import subprocess
import sys
import pypdfium2 as pdfium
from contextlib import closing

MAX_PAGES = 20
MAX_TEXT = 50000


def extract(data):
    if not data.startswith(b'%PDF-') or len(data) > 8 * 1024 * 1024:
        raise ValueError('invalid PDF')
    with pdfium.PdfDocument(data) as document:
        if not 0 < len(document) <= MAX_PAGES:
            raise ValueError('page limit')
        result = []
        total = 0
        for index in range(len(document)):
            with closing(document[index]) as page:
                with closing(page.get_textpage()) as textpage:
                    if textpage.count_chars() > MAX_TEXT:
                        raise ValueError('text limit')
                    text = textpage.get_text_bounded().strip()
                method = 'PDF_TEXT'
                if len(text) < 30:
                    width, height = page.get_size()
                    if not (0 < width <= 14400 and 0 < height <= 14400):
                        raise ValueError('invalid page dimensions')
                    scale = min(2.5, math.sqrt(3000000 / (width * height)))
                    with closing(page.render(scale=scale, force_bitmap_format=pdfium.raw.FPDFBitmap_BGR)) as bitmap:
                        raw = bytes(bitmap.buffer)
                        rows = []
                        for y in range(bitmap.height):
                            row = raw[y * bitmap.stride:y * bitmap.stride + bitmap.width * 3]
                            rgb = bytearray(len(row))
                            rgb[0::3], rgb[1::3], rgb[2::3] = row[2::3], row[1::3], row[0::3]
                            rows.append(rgb)
                        ppm = f'P6\n{bitmap.width} {bitmap.height}\n255\n'.encode() + b''.join(rows)
                    # Fixed command/arguments. PDF-controlled strings never enter a shell.
                    ocr = subprocess.run(['tesseract', 'stdin', 'stdout', '-l', 'deu+eng', '--psm', '3'],
                                         input=ppm, capture_output=True, timeout=15, check=True)
                    text = ocr.stdout.decode('utf-8', errors='strict').strip()
                    method = 'OCR'
                total += len(text)
                if total > MAX_TEXT:
                    raise ValueError('text limit')
                result.append({'page': index + 1, 'method': method, 'text': text})
        if not any(page['text'] for page in result):
            raise ValueError('no readable text')
        return {'sha256': hashlib.sha256(data).hexdigest(), 'pages': result,
                'text': '\n\n'.join(f"[Seite {p['page']} / {p['method']}]\n{p['text']}" for p in result),
                'requiresReview': True}


if __name__ == '__main__':
    resource.setrlimit(resource.RLIMIT_AS, (768 * 1024 * 1024, 768 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CPU, (55, 55))
    resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024 * 1024, 16 * 1024 * 1024))
    try:
        data = sys.stdin.buffer.read(8 * 1024 * 1024 + 1)
        print(json.dumps(extract(data), ensure_ascii=False))
    except Exception:
        # No filenames, document data or native exception messages in logs.
        print(json.dumps({'error': 'PDF konnte nicht innerhalb der Schutzgrenzen gelesen werden'}))
        sys.exit(1)
