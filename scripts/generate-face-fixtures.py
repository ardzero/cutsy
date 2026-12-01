# External reference runtime only.
import ast,json,os
from pathlib import Path
p=Path(os.environ['REFERENCE_ROOT'])/'studio/facecam.py'
module=ast.parse(p.read_text());names=['clean','_corner','_overlap','_best_box','_peaks','_plausible','_local']
import numpy as np
ns=dict(W=320,H=180,FW=1280,FH=720,EDGE_FLUSH=.02,EDGE=2.2,MIN_SIZE=.12,MAX_SIZE=.6,ASPECT_MIN=.55,ASPECT_MAX=3.2,STILL_SHARE=.3,STILL_MIN=6.,STILL_FRAC=.35,np=np)
exec(compile(ast.Module(body=[n for n in module.body if isinstance(n,ast.FunctionDef) and n.name in names],type_ignores=[]),str(p),'exec'),ns)
out={'clean':[],'corners':[],'overlap':[]}
for box in [dict(x=0,y=0,w=.2,h=.2),dict(x=.99,y=.99,w=.2,h=.2),dict(x=-1,y=2,w=0,h=1)]:out['clean'].append(dict(input=box,output=ns['clean'](box)))
for coords in [(0,0,100,100),(1820,0,1920,100),(800,900,1000,1080),(400,300,700,700)]:out['corners'].append(dict(input=coords,output=ns['_corner'](*coords,1920,1080)))
for box in [(.1,.1,.2,.2),(.5,.5,.3,.4)]:
 a=dict(x=32,y=18,x1=96,y1=54);out['overlap'].append(dict(a=a,box=dict(zip(['x','y','w','h'],box)),output=ns['_overlap'](a,box)))
Path('tests/fixtures/facecam.json').write_text(json.dumps(out,indent=2)+'\n')
# Public-domain NASA portrait. Exact inference reference, not expected to be bit-identical to native detector.
import cv2
img=cv2.imread('tests/fixtures/faces/astronaut.png')
det=cv2.FaceDetectorYN.create(str(Path(os.environ['REFERENCE_ROOT'])/'studio/models/face_detection_yunet_2023mar.onnx'),'',(512,512),.75,.3,50)
_,faces=det.detect(img)
Path('tests/fixtures/faces/boxes.json').write_text(json.dumps([list(map(float,f[:4])) for f in faces],indent=2)+'\n')

profile=[1,2,9,1,1,8,8,2,1]
out['peaks']=[dict(profile=profile,output=ns['_peaks'](np.array(profile),40))]
still=np.full((180,320),20,dtype=np.float32);still[:60,:80]=2
light=np.full((180,320),100,dtype=np.float32)
vertical=[(80,8.)];horizontal=[(60,7.)]
boxes=ns['_local'](vertical,horizontal,still,light)
out['local']=dict(vertical=vertical,horizontal=horizontal,output=boxes)
Path('tests/fixtures/facecam.json').write_text(json.dumps(out,indent=2)+'\n')
