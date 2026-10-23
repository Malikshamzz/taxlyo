from pypdf import PdfReader
import sys
sys.stdout.reconfigure(encoding='utf-8')
r=PdfReader('docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf')
for i in range(48,60):
 t=r.pages[i].extract_text() or ''
 foot=[x.strip() for x in t.splitlines() if x.strip().startswith('*') or x.strip().startswith('**') or x.strip().startswith('***')]
 if foot: print('PAGE',i+1,*foot,sep='\n')
