# Run only in the external reference environment.
import ast,json,os
from pathlib import Path
p=Path(os.environ['REFERENCE_ROOT'])/'studio/split.py'
names=['_tracks','_alive','_presence','_median','_shot','build','_even','cuts','full_box','half_box','layout_of','graph','cap_places']
module=ast.parse(p.read_text())
ns=dict(W=1080,H=1920,HALF=960,SPEAKER=.05,EVERY=5,BG=.5,SEEN=.3,HOLD=2.,SHORT=1.,MAX_SEGMENTS=60,CAP_Y=dict(split=960,full=1450,fit=1444))
exec(compile(ast.Module(body=[n for n in module.body if isinstance(n,ast.FunctionDef) and n.name in names],type_ignores=[]),str(p),'exec'),ns)
out={'layouts':[],'cuts':[],'graphs':[]}
for people in [[],[(400,360,150,160)],[(400,360,150,160),(1400,350,180,190)],[(50,40,20,20)],[(400,360,150,160),(1400,350,180,190),(900,200,140,140)]]:
 mode,boxes=ns['layout_of'](people,1920,1080)
 out['layouts'].append(dict(people=people,mode=mode,boxes=boxes))
for diffs in [[0,1,1,30,1,1,1,60,1], [0]*40, [0,15,16,17,18,100,80,20,21]]:
 out['cuts'].append(dict(diffs=diffs,output=ns['cuts'](diffs)))
segments=[dict(a=0,b=60,mode=x['mode'],boxes=x['boxes']) for x in out['layouts'][:3]]
for segs in [[s] for s in segments]+[[dict(s,a=i*60,b=(i+1)*60) for i,s in enumerate(segments)]]:
 plan=dict(fps=30,frames=segs[-1]['b'],w=1920,h=1080,segments=segs)
 out['graphs'].append(dict(plan=plan,output=ns['graph'](plan),places=ns['cap_places'](plan)))
Path('tests/fixtures/split.json').write_text(json.dumps(out,separators=(',',':'))+'\n')

import numpy as np
looks=[(i,[(100+i*.01,90,40,45),(350,90,40,45)] if i<60 else [(240,90,40,45)], [np.full((24,24), (i%3)*3,dtype=np.uint8) for _ in range(2 if i<60 else 1)]) for i in range(0,120,5)]
diffs=[0]+[1]*59+[60]+[1]*59
out['build']=[dict(diffs=diffs,looks=[dict(frame=n,faces=faces,patches=[p.flatten().tolist() for p in patches]) for n,faces,patches in looks],output=ns['build'](diffs,looks,1920,1080,480,30))]
Path('tests/fixtures/split.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
