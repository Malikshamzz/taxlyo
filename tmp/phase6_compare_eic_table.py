from pypdf import PdfReader
import re, sys
sys.stdout.reconfigure(encoding='utf-8')
r=PdfReader('docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf')
rows=[]
for pi in range(48,60):
    text=r.pages[pi].extract_text() or ''
    for ln in text.splitlines():
        s=ln.strip()
        toks=re.findall(r'\*+|[\d,]+',s)
        if len(toks)!=10 or '*' not in s and not re.match(r'^[\d,]+\s+[\d,]+\s+',s):
            continue
        try:
            vals=[int(t.replace(',','')) if not t.startswith('*') else t for t in toks]
        except Exception:
            continue
        if not all(isinstance(x,int) for x in vals[:2]): continue
        if vals[1]-vals[0] not in (25,49,50): continue
        rows.append((pi+1,ln,vals))
print('rows parsed',len(rows),'first/last',rows[0] if rows else None,rows[-1] if rows else None)
params={
0:(849000,64900,1062000,1773000,1910400,2621400,765,765,0,100),
1:(1273000,432800,2335000,3047000,5043400,5755400,3400,1598,300,0),
2:(1788000,715200,2335000,3047000,5731000,6443000,4000,2106,100,300),
3:(1788000,804600,2335000,3047000,6155500,6867500,4500,2106,100,300),
}
def round_half_up(n,d): return (2*n+d)//(2*d)
def round_dollar(c): return ((abs(c)+50)//100)*100*(1 if c>=0 else -1)
def pct(c,n,d): return round_half_up(c*n,d)
def calc(amount_dollars,k,group):
    if amount_dollars<=0:return 0
    earned,maxcredit,start_o,start_m,end_o,end_m,pin,pout,term_o,term_m=params[k]
    start=start_m if group else start_o; end=end_m if group else end_o; terminal=term_m if group else term_o
    a=amount_dollars*100
    low=(a//5000)*5000; high=low+5000
    if a>=end:return 0
    if low<end and high>=end:return terminal
    if low>=end:return 0
    if low<earned and high>earned:return maxcredit
    mid=low+2500
    if mid<=earned: d=pct(mid,pin,10000)
    elif mid<=start:d=maxcredit
    else:d=max(0,maxcredit-pct(mid-start,pout,10000))
    return min(maxcredit,round_dollar(d))
# Source columns 0..3 are single group, 4..7 MFJ.
diffs=[]
for page,line,v in rows:
    low,high,*credits=v
    # Values are dollars; convert dollars to cents for comparison.
    for col,actual in enumerate(credits):
        child=col%4; group=col>=4
        expected=calc(low+1,child,group)  # IRS interval lower edge except first starts at $1.
        # 2025 table asterisk means table-specific residual credit; encode source asterisk as unknown marker.
        actual_cents=actual*100 if isinstance(actual,int) else actual
        if actual_cents != expected:
            diffs.append((page,low,high,child,'MFJ' if group else 'other',actual_cents,expected,line))
print('mismatches',len(diffs))
for x in diffs[:80]: print(x)
