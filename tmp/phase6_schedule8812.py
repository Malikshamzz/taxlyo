from pypdf import PdfReader
import sys
sys.stdout.reconfigure(encoding='utf-8')
r=PdfReader('docs/accuracy-samples/source-snapshots/2025/f1040s8--2025.pdf')
for i,p in enumerate(r.pages):
 t=p.extract_text() or ''
 print('\n---PDF PAGE',i+1,'---\n'+t[:8000])
