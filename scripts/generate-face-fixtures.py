# External reference runtime only. OpenCV 4.12.0.88 and NumPy 2.2.6.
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
import sys,types
studio=types.ModuleType('studio');studio.ai=types.SimpleNamespace(see=lambda *a:(current,0,0));studio.usage=types.SimpleNamespace(record=lambda *a:None)
sys.modules['studio']=studio
node=next(n for n in module.body if isinstance(n,ast.FunctionDef) and n.name=='_ask_cam')
exec(compile(ast.Module(body=[node],type_ignores=[]),str(p),'exec'),ns)
ns['AI_CAM']='{w} {h}'
ns['__name__']='studio.facecam'
ns['__package__']='studio'
out['answers']=[]
for answer in [None,{},dict(found=False),dict(found=True,box_2d=[100,100,400,400]),dict(found=True,box_2d=[-5,200,1400,800]),dict(found=True,box_2d=[1,2,3])]:
 current=json.dumps(answer)
 looked,box=ns['_ask_cam'](b'fixture')
 out['answers'].append(dict(input=answer,output=dict(looked=looked,box=box)))
Path('tests/fixtures/facecam.json').write_text(json.dumps(out,indent=2)+'\n')
import hashlib
bgr=np.fromfunction(lambda y,x,c:(x*19+y*37+c*43)%256,(36,64,3),dtype=int).astype(np.uint8)
gray=cv2.cvtColor(bgr,cv2.COLOR_BGR2GRAY)
vision=dict(bgr=bgr.flatten().tolist(),gray=hashlib.sha256(gray.tobytes()).hexdigest(),edges=hashlib.sha256((cv2.Canny(gray,60,160)>0).astype(np.uint8).tobytes()).hexdigest(),area=cv2.resize(gray,(13,7),interpolation=cv2.INTER_AREA).flatten().tolist(),linear=cv2.resize(gray[4:22,5:30],(24,24)).flatten().tolist())
Path('tests/fixtures/vision.json').write_text(json.dumps(vision,separators=(',',':'))+'\n')
