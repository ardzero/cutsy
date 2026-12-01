# Run only in the external reference Python environment, never in the application.
# Usage: /private/tmp/cutsy-render-reference-env/bin/python scripts/generate-render-fixtures.py
# Stubs isolate unrelated media/face detection imports; functions under test are unchanged.
import sys,types,json,ast,os
from pathlib import Path
sys.path.insert(0,os.environ['REFERENCE_ROOT'])
face=types.ModuleType('studio.facecam')
p=Path(os.environ['REFERENCE_ROOT']) / 'studio/facecam.py'
node=next(n for n in ast.parse(p.read_text()).body if isinstance(n,ast.FunctionDef) and n.name=='clean')
exec(compile(ast.Module(body=[node],type_ignores=[]),str(p),'exec'),face.__dict__)
sys.modules['studio.facecam']=face
sys.modules['studio.split']=types.ModuleType('studio.split')
media=types.ModuleType('studio.media');media.NO_WINDOW=0;media.run=lambda *a,**k:None
sys.modules['studio.media']=media
from studio import templates as t,render as r
# Emoji are tested through the bundled PNG path; ASS fixtures exclude them.
r.emoji_font=lambda:None
out={'clean':[],'ass':[],'filters':[]}
raws=[{},None,{'cap':{'size':999,'per':0,'y':2,'hi':'#abcabc','anim':'invalid'},'hook':{'bg':False},'cam':{'x':99,'y':-5,'w':30,'h':20},'cam_src':{'x':.9,'y':0,'w':.7,'h':.2}}, *[x['look'] for x in t.BUILTIN]]
for raw in raws:out['clean'].append({'input':raw,'output':t.clean_look(raw)})
words=[{'w':w,'s':i*.35,'e':i*.35+.3} for i,w in enumerate(['This','is','great.','An','extraordinary','moment!'])]
for bt in t.BUILTIN:
 look=t.clean_look(bt['look']);lay,fg,hy,cy=r.geometry(1920,1080,look['layout'])
 hy=int(1920*look['hook']['y']/100) if look['hook']['y'] is not None else hy
 cy=int(1920*look['cap']['y']/100) if look['cap']['y'] is not None else cy
 inp=dict(words=words,start=0,end=3,hook='A great moment',cap=look['cap'],heading=look['hook'],hookY=hy,capY=cy,highlight=['great'])
 out['ass'].append({'id':bt['id'],'input':inp,'output':r.build_ass(words,0,3,inp['hook'],look['cap'],['great'],hy,cy,show_hook=look['hook']['show'],hook_look=look['hook'])})
for layout in t.LAYOUTS:
 for wh in [(1920,1080),(720,1280)]:
  lay,fg,hy,cy=r.geometry(*wh,layout)
  out['filters'].append(dict(layout=layout,width=wh[0],height=wh[1],geometry=dict(layout=lay,fg=fg,hookY=hy,capY=cy),output=r._filter(lay,fg)))
Path('tests/fixtures/render-templates.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
from PIL import ImageFont
metrics={}
for name in r.FONT_FILES:
 f=r._Font.get(name);pf=ImageFont.truetype(f.path,200)
 # This reference environment uses Pillow BASIC. Keep its hinted 200px advances.
 alphabet=[chr(i) for i in range(32,256)]+[chr(i) for i in range(0x600,0x780)]+[chr(i) for i in range(0x900,0x980)]
 advances={ch:pf.getlength(ch) for ch in alphabet}
 kern={}
 for a in alphabet[:224]:
  for b in alphabet[:224]:
   delta=pf.getlength(a+b)-advances[a]-advances[b]
   if delta:kern[a+b]=delta
 metrics[name]={'advances':advances,'kern':kern}
Path('assets/reference-font-metrics.json').write_text(json.dumps(metrics,ensure_ascii=False,separators=(',',':'))+'\n')
out['cam']=[]
for dst,src in [({'x':0,'y':0,'w':100,'h':40},{'x':0,'y':0,'w':.22,'h':.22}),({'x':65,'y':3,'w':30,'h':20},{'x':.7,'y':.1,'w':.2,'h':.3})]:
 plan=r.cam_plan(dst,src,1920,1080)
 out['cam'].append(dict(dst=dst,src=src,plan=plan,output=r.cam_filter(plan,'blur',608)))
out['height']=[dict(look=t.clean_look(x['look']),output=r.needed_height(x['look'])) for x in t.BUILTIN]
for script,text in [('ur','یہ ایک بات ہے'),('hi','यह एक बात है'),('','日本語です')]:
 look=t.clean_look({}); ws=[dict(w=w,s=i*.35,e=i*.35+.3) for i,w in enumerate(text.split())]
 inp=dict(words=ws,start=0,end=3,hook='A heading',cap=look['cap'],heading=look['hook'],hookY=466,capY=1440,script=script,note='A note')
 out['ass'].append(dict(id='script-'+(script or 'fallback'),input=inp,output=r.build_ass(ws,0,3,inp['hook'],look['cap'],[],466,1440,script=script,note=inp['note'],hook_look=look['hook'])))
Path('tests/fixtures/render-templates.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
