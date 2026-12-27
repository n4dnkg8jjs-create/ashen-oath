# python3 tools/gif.py <framedir> <out.gif> [scale] [fps]
import sys, glob
from PIL import Image
d, out = sys.argv[1], sys.argv[2]
scale = int(sys.argv[3]) if len(sys.argv) > 3 else 2
fps = int(sys.argv[4]) if len(sys.argv) > 4 else 30
fs = sorted(glob.glob(d + '/*.png'))
ims = [Image.open(f).convert('RGB') for f in fs]
ims = [im.resize((im.width * scale, im.height * scale), Image.NEAREST) for im in ims]
pal = ims[len(ims) // 2].quantize(colors=255, method=Image.MEDIANCUT)
q = [im.quantize(palette=pal, dither=Image.NONE) for im in ims]
q[0].save(out, save_all=True, append_images=q[1:], duration=int(1000 / fps), loop=0, optimize=True)
print(out, len(q), 'frames')
