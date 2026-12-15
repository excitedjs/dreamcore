from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
import json, sys, pathlib
class Flatten(BasePen):
    def __init__(self, gs): super().__init__(gs); self.paths=[]; self.path=[]
    def _moveTo(self,p): self.path=[p]
    def _lineTo(self,p): self.path.append(p)
    def _qCurveToOne(self,p1,p2):
        p0=self._getCurrentPoint()
        for i in range(1,5):
            t=i/4; u=1-t; self.path.append((u*u*p0[0]+2*u*t*p1[0]+t*t*p2[0],u*u*p0[1]+2*u*t*p1[1]+t*t*p2[1]))
    def _curveToOne(self,p1,p2,p3):
        p0=self._getCurrentPoint()
        for i in range(1,7):
            t=i/6; u=1-t; self.path.append((u**3*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t**3*p3[0],u**3*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t**3*p3[1]))
    def _closePath(self):
        out=[]
        for p in self.path:
            if not out or p!=out[-1]: out.append(p)
        if len(out)>1 and out[0]==out[-1]: out.pop()
        if len(out)>=3:self.paths.append(out)
    def _endPath(self): self._closePath()
font=TTFont(sys.argv[1] if len(sys.argv)>1 else 'C:/Windows/Fonts/simhei.ttf')
gs=font.getGlyphSet(); cmap=font.getBestCmap(); result={}
for char in '红星商店冰棍':
    pen=Flatten(gs); gs[cmap[ord(char)]].draw(pen)
    paths=pen.paths; points=[p for path in paths for p in path]
    xmin=min(p[0] for p in points); xmax=max(p[0] for p in points); ymin=min(p[1] for p in points); ymax=max(p[1] for p in points)
    size=max(xmax-xmin,ymax-ymin); cx=(xmax+xmin)/2; cy=(ymax+ymin)/2
    result[char]=[[[round((x-cx)/size,6),round((y-cy)/size,6)] for x,y in path] for path in paths]
pathlib.Path('work/letters').mkdir(parents=True,exist_ok=True)
pathlib.Path('work/letters/outlines.json').write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')
