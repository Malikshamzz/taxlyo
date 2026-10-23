from pypdf import PdfReader
import sys
sys.stdout.reconfigure(encoding='utf-8')
r=PdfReader('docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf')
for i in range(45,64):
 t=r.pages[i].extract_text() or ''
 print('\n--- PDF PAGE',i+1,'len',len(t),'---')
 print(t[:3000])
