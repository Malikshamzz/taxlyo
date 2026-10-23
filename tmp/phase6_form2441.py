from pypdf import PdfReader
import sys
sys.stdout.reconfigure(encoding='utf-8')
r=PdfReader('docs/accuracy-samples/source-snapshots/2025/f2441--2025.pdf')
for i in [0,1]: print('\n---PDF PAGE',i+1,'---\n'+(r.pages[i].extract_text() or '')[:6500])
