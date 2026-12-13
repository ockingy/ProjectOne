"""Extract events from the supplied Brightlingsea 2026 table for local display only."""
import calendar
import datetime as dt
import json
import re
import sys
import pypdfium2 as pdfium

B=pdfium.PdfDocument(sys.argv[1])
bse=[]
def add(events,m,d,t,h):
 events.append((dt.datetime(2026,m,d,int(t[:2]),int(t[2:]),tzinfo=dt.timezone.utc),float(h)))

for j,p in enumerate(list(B)[:3]):
 t=p.get_textpage()
 header=t.get_text_bounded()[:200]
 if not all(token in header for token in ('BRIGHTLINGSEA','UT(GMT)','2026')):
  raise ValueError('Expected Brightlingsea 2026 GMT pages')
 cols=[[] for _ in range(8)]
 for i in range(t.count_chars()):
  x,y,a,b=t.get_charbox(i);c=t.get_text_range(i,1)
  k=round((x-83)/62.25)
  if 0<=k<8 and 68+62.25*k<x<104+62.25*k and y<730 and c in '0123456789.':
   cols[k].append((y,x,c))
 for k,col in enumerate(cols):
  m=4*j+k//2+1;d=15*(k%2);last=1000;rows=[]
  for y,x,c in sorted(col,reverse=True):
   if not rows or rows[-1][0]-y>4:rows.append((y,[]))
   rows[-1][1].append((x,c))
  for y,row in rows:
   if last-y>12:d+=1
   last=y
   s=''.join(c for x,c in sorted(row))
   if not re.fullmatch(r'\d{5}\.\d',s):
    raise ValueError(f'Unexpected row in month {m}, day {d}')
   add(bse,m,d,s[:4],s[4:])
  if d!=(15 if k%2==0 else calendar.monthrange(2026,m)[1]):
   raise ValueError(f'Incomplete calendar for month {m}')

if len(bse)!=1411 or any(not 3 < (b[0]-a[0]).total_seconds()/3600 < 9 or (a[1]>3)==(b[1]>3) for a,b in zip(bse,bse[1:])):
 raise ValueError('Check the port, edition, event order and high/low alternation')
with open(sys.argv[2],'w',encoding='utf8') as out:
 json.dump([[int(t.timestamp()*1000),h] for t,h in bse],out)
print(len(bse),min(h for t,h in bse),max(h for t,h in bse),bse[0],bse[-1])
