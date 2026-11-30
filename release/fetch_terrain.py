"""Download an offline Terrarium DEM region. Extend by changing centre and radius."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
import math
from pathlib import Path
import urllib.request
from PIL import Image

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("--lat",type=float,default=24.81)
parser.add_argument("--lon",type=float,default=118.73)
parser.add_argument("--radius",type=int,default=3)
parser.add_argument("--detail-radius",type=int,default=3,
                    help="Radius of zoom 14 tiles for nearby shoreline detail")
args=parser.parse_args()
root=Path(__file__).resolve().parent.parent/"game"/"art"/"terrain"
root.mkdir(parents=True,exist_ok=True)
jobs=[]
for zoom,radius in [(10,args.radius),(12,1),(14,args.detail_radius)]:
    n=2**zoom
    x=int((args.lon+180)/360*n)
    y=int((1-math.asinh(math.tan(math.radians(args.lat)))/math.pi)/2*n)
    jobs.extend((zoom,xx,yy) for xx in range(x-radius,x+radius+1) for yy in range(y-radius,y+radius+1))

def download(tile):
    z,x,y=tile
    filename=f"{z}-{x}-{y}.webp"
    target=root/filename
    url=f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
    if not target.exists():
        with urllib.request.urlopen(url,timeout=35) as response:
            image=Image.open(BytesIO(response.read())).convert("RGB")
        image.save(target,lossless=True,method=4)
    return {"z":z,"x":x,"y":y,"file":filename}

with ThreadPoolExecutor(max_workers=4) as pool:
    tiles=list(pool.map(download,jobs))
manifest={"origin":{"lat":args.lat,"lon":args.lon},"encoding":"Terrarium",
          "attribution":"Mapzen/Tilezen terrain tiles. SRTM/GMTED2010 courtesy USGS; ETOPO1 courtesy NOAA.",
          "source":"https://registry.opendata.aws/terrain-tiles/","tiles":tiles}
(root/"manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
print(f"Downloaded {len(tiles)} DEM tiles to {root}")
