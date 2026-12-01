# Reference runtime only, never shipped as an application dependency.
import importlib.util, json, os
from pathlib import Path
p = Path(os.environ['REFERENCE_ROOT']) / 'studio/adskip.py'
spec = importlib.util.spec_from_file_location('reference_ads', p)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
base = 'https://video.ttvnw.net/channel/index.m3u8'
texts = ['''#EXTM3U
#EXT-X-TARGETDURATION:6
#EXT-X-MAP:URI="init.mp4"
#EXTINF:6,
a.ts
#EXT-X-DISCONTINUITY
#EXTINF:6,Amazon commercial
ad.ts
#EXTINF:6,
b.ts
''', '''#EXTM3U
#EXT-X-DATERANGE:ID="stitched-ad-1",START-DATE="2026-01-01T00:00:00Z",DURATION=6
#EXT-X-PROGRAM-DATE-TIME:2026-01-01T00:00:00Z
#EXTINF:6,
ad2.ts
#EXT-X-PROGRAM-DATE-TIME:2026-01-01T00:00:06Z
#EXTINF:6,
c.ts
#EXT-X-ENDLIST
''']
out=[]
for text in texts:
 target, ended, segments = m.parse(text,base)
 out.append(dict(text=text,base=base,parsed=dict(target=target,ended=ended,segments=segments),output=m.relay(base,text)))
Path('tests/fixtures/ad-playlists.json').write_text(json.dumps(out,indent=2)+'\n')
