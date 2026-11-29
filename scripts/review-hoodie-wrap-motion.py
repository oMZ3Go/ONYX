"""Review the paired real-browser --motion capture directories at native resolution."""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
HOODIES = ROOT / "public/images/design-studio/hoodies"
REGIONS = [
    "left-flank", "right-flank", "hem", "crown", "left-hood", "right-hood",
    "left-shoulder", "right-shoulder", "left-underarm", "right-underarm",
    "left-cuff", "right-cuff",
]
BACKGROUND = "#eff1f0"


def font(size):
    try:
        return ImageFont.truetype("DejaVuSans.ttf", size)
    except OSError:
        return ImageFont.load_default(size=size)


def open_layers():
    photos, masks = {}, {}
    for face in ["front", "back"]:
        filename = "hoodie-black-" + face + ".png"
        photos[face] = Image.open(HOODIES / filename).convert("RGBA")
        masks[face] = Image.open(HOODIES / "surfaces" / filename).convert("RGBA").getchannel("A")
    return photos, masks


def read_frame(directory, face, name, view):
    return Image.open(directory / f"{face}-{name}-{view}.png").convert("RGBA")


def compositor(photos, masks, face, paint):
    garment = Image.new("RGBA", paint.size, BACKGROUND)
    garment.alpha_composite(photos[face])
    print_color = paint.copy()
    print_color.putalpha(ImageChops.multiply(paint.getchannel("A"), masks[face]))
    garment.alpha_composite(print_color)
    return garment.convert("RGB")


def stationary_comparisons(before, after, samples, out):
    photos, masks = open_layers()
    plate = Image.new("RGB", (1170, 938), BACKGROUND)
    draw = ImageDraw.Draw(plate)
    draw.text((12, 10), "Four corners of the two photographs", font=font(25), fill="#172b3d")
    for i,name in enumerate(["upper-left","upper-right","lower-left","lower-right"]):
        draw.text((162+i*250,55), name.replace("-"," ").title(), font=font(17), fill="#172b3d")
        for side,face in enumerate(["front","back"]):
            dest = "back" if face=="front" else "front"
            for track,(folder,view,caption) in enumerate([(after,face,face.title()+" source"),(before,dest,"V3 "+dest.title()),(after,dest,"V4 "+dest.title())]):
                paint = read_frame(folder,face,name,view)
                frame = compositor(photos,masks,view,paint).resize((248,124),Image.Resampling.LANCZOS)
                y=85+(side*3+track)*140
                if i==0: draw.text((8,y+52),caption,font=font(15),fill="#172b3d")
                plate.paste(frame,(161+i*250,y))
    plate.save(out/"corner-receivers.webp", quality=91)
    plate = Image.new("RGB",(1115,707),BACKGROUND)
    draw = ImageDraw.Draw(plate)
    draw.text((10,9),"Hem to crown / artwork and destination exterior",font=font(23),fill="#172b3d")
    for i,title in enumerate(["Editable source","Unmasked receiver","Final receiver"]):
        draw.text((157+315*i,52),title,font=font(16),fill="#172b3d")
    for row,kind in enumerate(["ring","sticker","text"]):
        stats=json.loads((samples/f"{kind}.json").read_text())
        source=Image.open(samples/f"{kind}-original.png").convert("RGBA")
        dest=Image.open(samples/f"{kind}-actual.png").convert("RGBA")
        y=85+row*199
        draw.text((8,y+66),kind.title(),font=font(16),fill="#172b3d")
        unmasked=Image.new("RGBA",dest.size,"#dedfdf")
        unmasked.alpha_composite(dest)
        frames=[(compositor(photos,masks,stats["side"],source),(685,330,1089,550)),
                (unmasked,(685,0,1089,220)),(compositor(photos,masks,stats["dest"],dest),(685,0,1089,220))]
        for i,(frame,box) in enumerate(frames):
            plate.paste(frame.crop(box).resize((310,169),Image.Resampling.LANCZOS),(153+i*315,y))
    plate.save(out/"editable-receivers.webp",quality=92)

def compare(before, final, out):
    out.mkdir(parents=True, exist_ok=True)
    photos, masks = open_layers()
    reports = {"nativeSize": [1774, 887], "alphaThreshold": 32, "faces": {}}
    both = Image.new("RGB", (1204, 740), BACKGROUND)
    header = ImageDraw.Draw(both)
    header.text((18, 11), "One-pixel movement at the flank", fill="#182b3b", font=font(28))
    for which, face in enumerate(["front", "back"]):
        dest = "back" if face == "front" else "front"
        plate = Image.new("RGB", (1100, 2220), BACKGROUND)
        draw = ImageDraw.Draw(plate)
        draw.text((12,8), f"{face.title()} to {dest.title()} / moving across the photographs",
                  fill="#182b3b", font=font(26))
        draw.text((12,46), "Each pair shows the source above its receiver. Columns progress outward in native pixels.",
                  fill="#344955", font=font(17))
        for i, depth in enumerate([-105,-55,0,55,105]):
            draw.text((145+193*i,82), f"{depth:+d} px", fill="#182b3b", font=font(15))
        region_samples = {}
        for row, region in enumerate(REGIONS):
            y = 109+row*175
            draw.text((9,y+69), region.replace("-","\n"),font=font(14),fill="#253b47")
            stats = []
            for phase in range(5):
                x = 127+193*phase
                count = {}
                for n, view in enumerate([face,dest]):
                    paint = read_frame(final, face, f"{region}-{phase}", view)
                    image = compositor(photos,masks,view,paint)
                    plate.paste(image.resize((170,85), Image.Resampling.LANCZOS), (x, y+85*n))
                    alpha = ImageChops.multiply(paint.getchannel("A"),masks[view])
                    count[view] = int((np.asarray(alpha)>32).sum())
                stats.append(count)
            region_samples[region] = stats
        plate.save(out / f"{face}-contact-sweep.webp", quality=91)
        detach={}
        for label,directory in [("v3",before),("v4",final)]:
            paints = [read_frame(directory,face,f"flank-detach-{i}",dest) for i in range(5)]
            raw = [np.asarray(p.getchannel("A"))>32 for p in paints]
            visible = [np.asarray(ImageChops.multiply(p.getchannel("A"),masks[dest]))>32 for p in paints]
            counts=lambda masks: {
                "painted": [int(p.sum()) for p in masks],
                "changed": [int(np.logical_xor(a,b).sum()) for a,b in zip(masks,masks[1:])],
            }
            detach[label] = {"nativeArtwork":counts(raw),"visibleOnPhoto":counts(visible)}
            # Inspect the receiver at the instant before and after detaching.
            crop = (435, 335, 819, 807) if face == "front" else (998,335,1382,807)
            for side_by_side, phase in enumerate([2,3]):
                view = compositor(photos,masks,dest,paints[phase]).crop(crop)
                view.thumbnail((260,288),Image.Resampling.LANCZOS)
                x=15+which*598+side_by_side*275
                y=91+(0 if label=="v3" else 1)*326
                header.text((x,y-23), f"{label.upper()} · step {phase-2}",font=font(16), fill="#183546")
                both.paste(view,(x,y))
        header.text((15+which*598,46), face.title()+" source  /  "+dest.title()+" receiver",font=font(17),fill="#314651")
        reports["faces"][face]={"detachment":detach, "fiveStepVisibleCoverage":region_samples}
    both.save(out/"flank-motion-comparison.webp",quality=94)
    # These two captures include CSS masks, actual layout and on-canvas controls.
    pages=[Image.open(d/"back-flank-detach-3-workspace.png").convert("RGB") for d in [before,final]]
    for page in pages: page.thumbnail((750,370),Image.Resampling.LANCZOS)
    paired=Image.new("RGB",(max(p.width for p in pages)+18,sum(p.height for p in pages)+72), BACKGROUND)
    y=6
    for name,page in zip(["V3","V4"],pages):
        ImageDraw.Draw(paired).text((9,y),name,font=font(15),fill="#253b47")
        paired.paste(page,(9,y+22));y+=page.height+30
    paired.save(out/"native-workspace-comparison.webp",quality=90)
    (out/"native-motion.json").write_text(json.dumps(reports,indent=2)+"\n",encoding="utf8")


if __name__ == "__main__":
    if sys.argv[1]=="--stationary":
        stationary_comparisons(*[Path(arg) for arg in sys.argv[2:]])
    else:
        compare(*[Path(arg) for arg in sys.argv[1:]])
