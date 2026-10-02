"""Real PDFium/Tesseract checks using only synthetic in-memory documents."""
import hashlib
import unittest
import zlib
import pypdfium2 as pdfium
from contextlib import closing
from extract import extract

def pdf(objects):
    data=b'%PDF-1.4\n'; offsets=[0]
    for index,body in enumerate(objects,1):
        offsets.append(len(data));data+=f'{index} 0 obj\n'.encode()+body+b'\nendobj\n'
    start=len(data);data+=f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode()
    data+=b''.join(f'{offset:010d} 00000 n \n'.encode() for offset in offsets[1:])
    return data+f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF'.encode()

def text_pdf():
    stream=b'BT /F1 20 Tf 40 700 Td (Synthetic report: normal mobility, no pain today.) Tj ET'
    return pdf([b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',f'<< /Length {len(stream)} >>\nstream\n'.encode()+stream+b'\nendstream'])

def scanned_pdf():
    with pdfium.PdfDocument(text_pdf()) as document, closing(document[0]) as page, closing(page.render(scale=2,force_bitmap_format=pdfium.raw.FPDFBitmap_BGR)) as bitmap:
        raw=bytes(bitmap.buffer); pixels=bytearray()
        for y in range(bitmap.height):
            row=raw[y*bitmap.stride:y*bitmap.stride+bitmap.width*3];rgb=bytearray(len(row))
            rgb[0::3],rgb[1::3],rgb[2::3]=row[2::3],row[1::3],row[0::3];pixels.extend(rgb)
        compressed=zlib.compress(pixels); width,height=bitmap.width,bitmap.height
    stream=b'q 612 0 0 792 0 0 cm /Im0 Do Q'
    return pdf([b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>',f'<< /Type /XObject /Subtype /Image /Width {width} /Height {height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length {len(compressed)} >>\nstream\n'.encode()+compressed+b'\nendstream',f'<< /Length {len(stream)} >>\nstream\n'.encode()+stream+b'\nendstream'])

class ExtractionTest(unittest.TestCase):
    def test_text_and_checksum(self):
        data=text_pdf(); result=extract(data)
        self.assertIn('normal mobility',result['text']);self.assertEqual(result['pages'][0]['method'],'PDF_TEXT');self.assertEqual(result['sha256'],hashlib.sha256(data).hexdigest())
    def test_real_ocr(self):
        result=extract(scanned_pdf());self.assertEqual(result['pages'][0]['method'],'OCR');self.assertIn('normal mobility',result['text'])
    def test_malformed(self):
        for data in (b'not a PDF',b'%PDF-1.4 broken',b'%PDF-'+b'0'*(8*1024*1024)):
            with self.assertRaises(Exception): extract(data)
    def test_page_limit(self):
        data=pdf([b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids ['+b'3 0 R '*21+b'] /Count 21 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>'])
        with self.assertRaises(ValueError): extract(data)

if __name__=='__main__': unittest.main()
