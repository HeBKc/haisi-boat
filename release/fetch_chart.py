"""Build the local teaching chart from Natural Earth's physical land polygons.

Only coastline geometry is retained: no country codes or political boundaries.
Python standard library only. Optional argument: downloaded ne_10m_land.zip.
"""
from pathlib import Path
import hashlib
import json
import struct
import sys
import urllib.request
import zipfile
from io import BytesIO

SOURCE = 'https://naciscdn.org/naturalearth/10m/physical/ne_10m_land.zip'
BOUNDS = {'west':118.25, 'east':120.75, 'south':22.9, 'north':25.4}

def clip(points, axis, edge, keep_greater):
    result = []
    if not points:
        return result
    previous = points[-1]
    inside = lambda p: (p[axis] >= edge) if keep_greater else (p[axis] <= edge)
    for point in points:
        if inside(point) != inside(previous):
            t = (edge-previous[axis])/(point[axis]-previous[axis])
            result.append([previous[k]+t*(point[k]-previous[k]) for k in (0,1)])
        if inside(point):
            result.append(point)
        previous = point
    return result

def build(raw):
    rings = []
    with zipfile.ZipFile(BytesIO(raw)) as archive:
        data = archive.read(next(n for n in archive.namelist() if n.endswith('.shp')))
    cursor = 100
    while cursor < len(data):
        _, words = struct.unpack_from('>ii', data, cursor)
        cursor += 8
        record = memoryview(data)[cursor:cursor+words*2]
        cursor += words*2
        if struct.unpack_from('<i', record)[0] != 5:
            continue
        xmin,ymin,xmax,ymax = struct.unpack_from('<4d', record,4)
        if xmax < BOUNDS['west'] or xmin > BOUNDS['east'] or ymax < BOUNDS['south'] or ymin > BOUNDS['north']:
            continue
        parts, count = struct.unpack_from('<2i',record,36)
        starts = list(struct.unpack_from('<'+str(parts)+'i',record,44))+[count]
        offset = 44+4*parts
        for a,b in zip(starts,starts[1:]):
            points = [list(struct.unpack_from('<2d',record,offset+i*16)) for i in range(a,b)]
            if points[0] == points[-1]:
                points.pop()
            for axis,edge,greater in [(0,BOUNDS['west'],True),(0,BOUNDS['east'],False),(1,BOUNDS['south'],True),(1,BOUNDS['north'],False)]:
                points = clip(points,axis,edge,greater)
            if len(points) >= 3:
                rings.append([[round(x,6),round(y,6)] for x,y in points])
    return {'source':SOURCE,'dataset':'Natural Earth 1:10m physical land v5.1.1',
            'license':'Public domain','sha256':hashlib.sha256(raw).hexdigest(),
            'bounds':BOUNDS,'crs':'WGS84 longitude/latitude',
            'purpose':'Local coastline teaching chart; no administrative or international boundaries; not a surveyed nautical chart.',
            'rings':rings}

if __name__ == '__main__':
    raw = Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urllib.request.urlopen(SOURCE,timeout=90).read()
    target = Path(__file__).resolve().parent.parent/'game/art/navigation-coast.json'
    result = build(raw)
    target.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print(f'{len(result["rings"])} rings; {sum(map(len,result["rings"]))} vertices; {target.stat().st_size} bytes')
