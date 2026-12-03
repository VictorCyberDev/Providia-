import json
from html.parser import HTMLParser
from pathlib import Path
class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.visible=[]; self.attrs=[]; self.hidden=0
    def handle_starttag(self,tag,attrs):
        self.attrs.append((tag,dict(attrs)))
        if tag in ('script','style'): self.hidden+=1
    def handle_endtag(self,tag):
        if tag in ('script','style'): self.hidden-=1
    def handle_data(self, data):
        if not self.hidden: self.visible.append(data)
p=Page()
p.feed(Path("/tmp/pv-femi-page.html").read_text())
txt=" ".join(" ".join(p.visible).split())
for visible in ('8 January 2027','closing hour and time zone are not stated',
                'completed at least one academic session','First-year students are not eligible',
                '3.0 on a 4.0 scale','₦350,000 per year',
                'Accommodation, books, and living costs are excluded',
                'application, interview, and award are free','WAEC or NECO result'):
    assert visible in txt, visible
links=[a.get('href') for t,a in p.attrs if t=='a']
assert "https://www.femibewajifoundation.org/programs/undergraduate" in links
assert any('/signup' in s for s in links if s), "Missing optional signup link"
canon=[a.get('href') for t,a in p.attrs if t=='link' and a.get('rel')=='canonical']
assert canon==['http://127.0.0.1:39320/opportunities/femi-bewaji-undergraduate-2027'],canon
descs=[a.get('content','') for t,a in p.attrs if t=='meta' and a.get('name')=='description']
assert len(descs)==1 and '8 Jan 2027' in descs[0] and 'Not for first-year students' in descs[0],descs
assert not any(x in txt for x in ('11:59 p.m.', '11:59 pm', '23:59', 'Full scholarships available', 'full ride')), "An unsupported cut-off or funding claim leaked"
doc=json.loads(Path('tests/fixtures/scholarship-preview/femi-bewaji.review.json').read_text())
assert all(s.startswith('https://') for s in doc['record']['sources'])
assert 'https://www.femibewajifoundation.org/apply' in doc['record']['sources']
print('PASS fact-led scholarship HTML, eligibility, fee, date-only deadline, canonical and ungated provider path')
