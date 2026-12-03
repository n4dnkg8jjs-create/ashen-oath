"""Videos of every animation, for reviewing them: one MP4 per animation (1920 x 1080, 60 fps), all eight directions side by side.
Each plays at real speed for a few seconds, then at quarter speed. The header says which frame is showing (numbered from 1, as in the
guide), its sheet column and how long it lasts; the strip along the bottom shows every frame of the facing-camera row (S), with the
current one lit and the hit frame marked.

Run after the make_*.py scripts. Writes export/videos/ and export/knight_videos.zip. Needs ffmpeg."""
import json, math, os, subprocess, sys, zipfile
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'export', 'videos')
VW, VH, FPS = 1920, 1080, 60
SLOW = 4                                                  # the slow pass: a quarter speed
GAP_MS = 400                                              # between plays of a one-shot animation: the idle's first frame
BG, CELL, CELL_LINE, GROUND = (24, 27, 33), (74, 112, 62), (58, 88, 50), (88, 128, 76)
INK, DIM, ACC, HIT = (236, 238, 242), (150, 158, 170), (122, 196, 255), (255, 158, 64)
FONT_DIR = '/usr/share/fonts/opentype/inter/'


def font(w, size):
    for f in (FONT_DIR + 'Inter-%s.otf' % w, '/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if w != 'Regular' else '')):
        if os.path.exists(f): return ImageFont.truetype(f, size)
    return ImageFont.load_default()


F_TITLE, F_SUB, F_TAG, F_INFO, F_CELL, F_STRIP = font('SemiBold', 40), font('Regular', 24), font('Bold', 26), font('Medium', 28), font('SemiBold', 22), font('Medium', 18)


def path(*p): return os.path.join(HERE, *p)


def sets():
    """every sprite sheet to film: (folder, name, title, sheet, frame size, feet, rows, shadow, animations, marks)"""
    out = []
    for w in ('sword', 'flail', 'halberd', 'spear'):
        pre = 'knight_' if w == 'sword' else 'knight_%s_' % w
        J = json.load(open(path(pre + 'sheet.json')))
        marks = {J['strike']['column']: 'HIT'}
        if 'throw' in J: marks = {J['throw']['release_column']: 'RELEASE'}
        anims = [(k, a['from'], a['frames'], a['ms'], a.get('loop', False), 0) for k, a in J['animations'].items()]
        out.append(('knight/' + w, 'knight_' + w, 'Knight · ' + {'spear': 'javelin'}.get(w, w), path(pre + 'sheet_1x.png'),
                    (96, 96), (48, 72), J['rows'], path('knight_shadow.png'), anims, marks))
    for nm, sheet, js, sh in (('demon', 'demon_sheet.png', 'demon_sheet.json', 'demon_shadow.png'),
                              ('boss', 'boss/boss_sheet.png', 'boss/boss_sheet.json', 'boss/boss_shadow.png')):
        J = json.load(open(path(js)))
        anims = [(k, a['from'], a['frames'], a['ms'], k in ('idle', 'walk'), 0) for k, a in J['animations'].items()]
        out.append(('enemies', nm, {'demon': 'Demon', 'boss': 'Ram-headed boss'}[nm], path(sheet), (J['frame']['w'], J['frame']['h']),
                    (J['feet']['x'], J['feet']['y']), J['rows'], path(sh), anims, {J['strike']['column']: 'HIT'}))
    if os.path.exists(path('bloater_sheet.json')):                                    # the bloater (as the demon)
        J = json.load(open(path('bloater_sheet.json')))
        anims = [(k, a['from'], a['frames'], a['ms'], a.get('loop', k in ('idle', 'walk')), 0) for k, a in J['animations'].items()
                 if isinstance(a, dict) and 'from' in a]
        sh = J.get('shadow'); sh = sh.get('image') if isinstance(sh, dict) else sh
        sh = path(sh) if isinstance(sh, str) and os.path.exists(path(sh)) else None
        marks = {}
        if 'pop' in J and 'pop' in J['animations']: marks = {J['animations']['pop']['from'] + J['pop']['damage_frame']: 'DAMAGE'}
        out.append(('enemies', 'bloater', 'Bloater', path(J['image']), (J['frame']['w'], J['frame']['h']), (J['feet']['x'], J['feet']['y']),
                    J['rows'], sh, anims, marks))
    for js, nm, title in (('monolith_sheet.json', 'monolith', 'Demonic monolith'), ('monolith_boss/monolith_boss_sheet.json', 'monolith_boss', 'Monolith boss')):
        if not os.path.exists(path(js)): continue
        J = json.load(open(path(js)))
        anims = [(k, 0, a['frames'], a['ms'], a.get('loop', False), a['row']) for k, a in J['animations'].items()]
        marks = {}
        out.append(('enemies', nm, title, path(os.path.dirname(js), J['image']), (J['frame']['w'], J['frame']['h']),
                    (J['base']['x'], J['base']['y']), ['(one view)'], None, anims, marks))
    return out


def run(folder, name, title, sheet_p, fsz, feet, rows, shadow_p, anims, marks, only=None):
    sheet = Image.open(sheet_p).convert('RGBA'); fw, fh = fsz
    shadow = Image.open(shadow_p).convert('RGBA') if shadow_p else None
    idle = next(a for a in anims if a[0] == 'idle')
    made = []
    for kind, c0, n, ms, loop, row0 in anims:
        if only and kind not in only: continue
        ms = [ms] * n if isinstance(ms, int) else list(ms)
        multi = len(rows) > 1
        def frame(r, c, rr=None):                          # one frame, shadow under it
            y = (r if multi else (row0 if rr is None else rr)) * fh
            im = Image.new('RGBA', (fw, fh))
            if shadow: im.alpha_composite(shadow)
            im.alpha_composite(sheet.crop((c * fw, y, c * fw + fw, y + fh)))
            return im
        # the crop: everything this animation ever covers in any direction (and the idle frame shown between plays)
        box = None
        for r in range(len(rows)):
            for c, rr in [(c0 + i, None) for i in range(n)] + ([] if loop else [(idle[1], idle[5])]):
                b = frame(r, c, rr).getbbox()
                if b: box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
        box = (max(0, box[0] - 4), max(0, box[1] - 4), min(fw, box[2] + 4), min(fh, box[3] + 4))
        cw, ch = box[2] - box[0], box[3] - box[1]
        cols_, rws = (4, 2) if multi else (1, 1)
        sw_ = min(150, (VW - 80) // n - 8)
        ts = max([k for k in range(1, 5) if cw * k <= sw_ and ch * k <= 104] or [0])
        bh = 116 if ts else 44                             # the strip's boxes: a thumbnail each, or just the number
        top, bot, gap = 128, (182 if ts else 96), 16
        aw, ah = VW - 80, VH - top - bot - 8
        s = 1
        for k in range(12, 0, -1):
            if cols_ * cw * k + (cols_ - 1) * gap <= aw and rws * ch * k + (rws - 1) * gap <= ah: s = k; break
        if s > 3 and s % 2: s -= 1                         # whole even blocks: the video's colour sampling then never smears an edge
        gw, gh = cols_ * cw * s + (cols_ - 1) * gap, rws * ch * s + (rws - 1) * gap
        gx0, gy0 = ((VW - gw) // 2) & ~1, (top + (ah - gh) // 2) & ~1
        fy = feet[1] - box[1]
        def grid(c, idle_gap=False):
            im = Image.new('RGB', (VW, VH), BG); d = ImageDraw.Draw(im)
            for r, rn in enumerate(rows):
                x, y = gx0 + (r % cols_) * (cw * s + gap), gy0 + (r // cols_) * (ch * s + gap)
                d.rectangle((x, y, x + cw * s - 1, y + ch * s - 1), fill=CELL, outline=CELL_LINE)
                d.rectangle((x, y + fy * s, x + cw * s - 1, y + fy * s + 1), fill=GROUND)          # the ground line: bob and air show against it
                fr = frame(r, c, idle[5] if idle_gap else None).crop(box).resize((cw * s, ch * s), Image.NEAREST)
                im.paste(fr, (x, y), fr)
                if multi: d.text((x + 10, y + 8), rn, font=F_CELL, fill=INK, stroke_width=3, stroke_fill=(20, 30, 20))
            return im
        # the bottom strip: each frame of the first row, numbered, its time under it
        def strip(d, im, cur):
            y0 = VH - bot + 14; x0 = (VW - n * (sw_ + 8) + 8) // 2
            for i in range(n):
                x = x0 + i * (sw_ + 8); lit = i == cur; col = c0 + i
                d.rectangle((x, y0, x + sw_ - 1, y0 + bh), fill=(46, 52, 62) if lit else (34, 38, 46), outline=ACC if lit else (54, 60, 70), width=3 if lit else 1)
                if ts:
                    th = frame(0, col).crop(box).resize((cw * ts, ch * ts), Image.NEAREST)
                    im.paste(th, (x + (sw_ - cw * ts) // 2, y0 + 4 + (104 - ch * ts) // 2), th)
                lab = '%d' % (i + 1) if not ts else '%d · %dms' % (i + 1, ms[i])
                tw = d.textlength(lab, font=F_STRIP)
                d.text((x + (sw_ - tw) / 2, y0 + (122 if ts else 11)), lab, font=F_STRIP, fill=INK if lit else DIM)
                if col in marks:
                    mw = d.textlength(marks[col], font=F_STRIP)
                    d.rectangle((x + (sw_ - mw) / 2 - 6, y0 - 12, x + (sw_ + mw) / 2 + 6, y0 + 12), fill=HIT)
                    d.text((x + (sw_ - mw) / 2, y0 - 11), marks[col], font=F_STRIP, fill=(30, 20, 10))
        def canvas(cur, slow, gap_):
            im = grid(idle[1] if gap_ else c0 + cur, gap_); d = ImageDraw.Draw(im)
            d.text((40, 22), '%s · %s' % (title, kind), font=F_TITLE, fill=INK)
            same = len(set(ms)) == 1
            sub = '%d frames · %s · %s · %s' % (n, ('%d ms each' % ms[0]) if same else 'ms ' + ', '.join(map(str, ms)),
                                               'loops' if loop else 'plays once', ('sheet columns %d–%d' % (c0, c0 + n - 1)) if multi else 'sheet row %d' % row0)
            d.text((40, 76), sub, font=F_SUB, fill=DIM)
            tag = ('QUARTER SPEED' if slow else 'REAL SPEED')
            tw = d.textlength(tag, font=F_TAG)
            d.rounded_rectangle((VW - 40 - tw - 32, 22, VW - 40, 66), 10, fill=(255, 196, 64) if slow else (92, 200, 120))
            d.text((VW - 40 - tw - 16, 29), tag, font=F_TAG, fill=(20, 22, 26))
            info = ('between plays: the idle, frame 1' if gap_ else
                    'frame %d of %d · %s %d · %d ms' % (cur + 1, n, 'column' if multi else 'column', c0 + cur, ms[cur]))
            iw = d.textlength(info, font=F_INFO)
            d.text((VW - 40 - iw, 78), info, font=F_INFO, fill=DIM if gap_ else INK)
            strip(d, im, -1 if gap_ else cur)
            return im.tobytes()
        # the timeline: (canvas key, ms) in order
        cyc = sum(ms) + (0 if loop else GAP_MS)
        seq = []
        for _ in range(max(2, math.ceil(4200 / cyc))):
            seq += [((i, False, False), ms[i]) for i in range(n)]
            if not loop: seq.append(((0, False, True), GAP_MS))
        for _ in range(max(1, min(2, int(10000 // (cyc * SLOW))))):
            seq += [((i, True, False), ms[i] * SLOW) for i in range(n)]
            if not loop: seq.append(((0, True, True), GAP_MS))
        cache = {}
        os.makedirs(os.path.join(OUT, folder), exist_ok=True)
        fn = os.path.join(OUT, folder, '%s_%s.mp4' % (name, kind))
        ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (VW, VH), '-r', str(FPS),
                               '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium',
                               '-tune', 'animation', '-crf', '16', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                               '-movflags', '+faststart', fn], stdin=subprocess.PIPE)
        t = 0.0; shown = 0
        for key, dur in seq:
            t += dur
            if key not in cache: cache[key] = canvas(*key)
            while shown < round(t * FPS / 1000.0):
                ff.stdin.write(cache[key]); shown += 1
        ff.stdin.close(); ff.wait()
        made.append(fn); print('  %s (%.1f s, scale %dx)' % (os.path.relpath(fn, HERE), shown / FPS, s), flush=True)
    return made


def main():
    only = sys.argv[1:]                                     # e.g. knight_sword  (or knight_sword:walk,run)
    want = {a.split(':')[0]: (a.split(':')[1].split(',') if ':' in a else None) for a in only}
    for st in sets():
        if want and st[1] not in want: continue
        run(*st, only=want.get(st[1]) if want else None)
    zp = os.path.join(HERE, 'export', 'knight_videos.zip')
    if os.path.exists(zp): os.remove(zp)
    with zipfile.ZipFile(zp, 'w', zipfile.ZIP_STORED) as z:
        for root, _, files in os.walk(OUT):
            for f in sorted(files):
                p = os.path.join(root, f); z.write(p, os.path.relpath(p, os.path.dirname(OUT)))
    print('zipped', zp, '(%.1f MB)' % (os.path.getsize(zp) / 1e6))


if __name__ == '__main__':
    main()
