import sys
from PIL import Image
out, cols, *fs = sys.argv[1:]
cols = int(cols)
ims = [Image.open(f).convert('RGB') for f in fs]
w, h = ims[0].size
ims = [i.resize((int(i.width * h / i.height), h)) for i in ims]
rows = (len(ims) + cols - 1) // cols
W = max(sum(i.width for i in ims[r * cols:(r + 1) * cols]) + 8 * (cols - 1) for r in range(rows))
s = Image.new('RGB', (W, rows * h + 8 * (rows - 1)), 'white')
for r in range(rows):
    x = 0
    for i in ims[r * cols:(r + 1) * cols]:
        s.paste(i, (x, r * (h + 8)))
        x += i.width + 8
s.save(out, quality=88)
print(s.size)
