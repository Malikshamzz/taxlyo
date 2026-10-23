from pypdf import PdfReader
import sys
sys.stdout.reconfigure(encoding='utf-8')
for file, needles in [
 ('i2441--2025.pdf',['Credit Limit Worksheet','Line 11']),
 ('i8863--2025.pdf',['Credit Limit Worksheet']),
 ('f8880--2025.pdf',['Credit Limit Worksheet']),
 ('i1040s8--2025.pdf',['Credit Limit Worksheet A','Credit Limit Worksheet B','Worksheet A']),
]:
 p='docs/accuracy-samples/source-snapshots/2025/'+file
 r=PdfReader(p)
 print('\n###',file)
 for i,page in enumerate(r.pages):
  t=page.extract_text() or ''
  if any(n.lower() in t.lower() for n in needles):
   print('\n--- PDF PAGE',i+1,'---\n'+t[:5000])
