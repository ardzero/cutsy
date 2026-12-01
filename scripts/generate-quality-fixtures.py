# Run in the external reference environment. Application code never imports Python.
import ast, json, os, types
from pathlib import Path
root = Path(os.environ['REFERENCE_ROOT'])
path = root / 'studio/quality.py'
module = ast.parse(path.read_text())
functions = [node for node in module.body if isinstance(node, ast.FunctionDef) and node.name in ('motion_map', 'static_ranges', 'static_overlap')]
ns = {'Path': Path, 'config': types.SimpleNamespace(STATIC_THRESHOLD=.4, STATIC_MIN_SECONDS=6), 're': __import__('re'), '_PTS': __import__('re').compile(r'pts_time:([0-9.]+)'), '_YAVG': __import__('re').compile(r'lavfi\.signalstats\.YAVG=([0-9.]+)'), '_FFMPEG':'ffmpeg'}
exec(compile(ast.Module(body=functions,type_ignores=[]), str(path), 'exec'), ns)
out = []
for pairs in [[], [[0,.1],[2,.2],[4,.3]], [[0,.1],[2,.2],[4,.4],[6,.1],[8,.1],[10,.1]], [[0,.4],[2,.39],[4,.39],[6,.39],[8,2]]]:
 ns['motion_map'] = lambda *args, pairs=pairs: pairs
 ranges = ns['static_ranges']('fixture')
 out.append(dict(pairs=pairs,ranges=ranges,checks=[dict(start=a,end=b,overlap=ns['static_overlap'](a,b,ranges)) for a,b in [(0,12),(1,7),(3,4),(8,10)]]))
Path('tests/fixtures/quality.json').write_text(json.dumps(out,indent=2)+'\n')
