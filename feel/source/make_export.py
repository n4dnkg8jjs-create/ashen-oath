"""Gathers every finished sprite into one organised folder, export/sprites/, and zips it as export/knight_sprites.zip.
Run after the make_*.py scripts. Each JSON is rewritten so its file names match where the files now sit."""
import json, os, shutil, glob, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'export', 'sprites')
WEAPONS = ['sword', 'flail', 'halberd', 'spear']


def cp(src, dst):
    if dst.endswith('.gif'): return                     # (animated previews are left out: the videos show every animation, and the
    os.makedirs(os.path.dirname(dst), exist_ok=True)    # pack stays small enough to pass around)
    shutil.copy2(os.path.join(HERE, src), dst)


def main():
    if os.path.isdir(OUT): shutil.rmtree(OUT)
    # ---- the knight: one folder per weapon, everything named for its weapon
    kn = os.path.join(OUT, 'knight')
    cp('knight_shadow.png', os.path.join(kn, 'knight_shadow.png')); cp('knight_shadow_4x.png', os.path.join(kn, 'knight_shadow_4x.png'))
    for w in WEAPONS:
        pre = 'knight_' if w == 'sword' else 'knight_%s_' % w
        new = 'knight_%s_' % w
        d = os.path.join(kn, w)
        cp(pre + 'sheet_1x.png', os.path.join(d, new + 'sheet.png'))
        cp(pre + 'sheet_4x.png', os.path.join(d, new + 'sheet_4x.png'))
        if w == 'spear':
            for f in ('spear_projectile.png', 'spear_projectile_4x.png', 'spear_projectile_shadow.png', 'spear_projectile_shadow_4x.png'):
                cp(f, os.path.join(d, f))
        gifn = 'preview_8dir.gif' if w == 'sword' else 'preview_8dir_%s.gif' % w
        cp(gifn, os.path.join(d, 'preview_%s_8dir.gif' % w))
        J = json.load(open(os.path.join(HERE, pre + 'sheet.json')))
        J['sheet']['image'] = new + 'sheet.png'; J['sheet']['shadow'] = '../knight_shadow.png'
        J['sheet_4x']['image'] = new + 'sheet_4x.png'; J['sheet_4x']['shadow'] = '../knight_shadow_4x.png'
        json.dump(J, open(os.path.join(d, new + 'sheet.json'), 'w'), indent=1)
    cp('preview_knight_weapons.png', os.path.join(kn, 'preview_knight_weapons.png'))
    # ---- the enemies
    en = os.path.join(OUT, 'enemies')
    for f in ('demon_sheet.png', 'demon_sheet.json', 'demon_shadow.png', 'preview_demon_8dir.gif'):
        if os.path.exists(os.path.join(HERE, f)): cp(f, os.path.join(en, 'demon', f))
    for f in sorted(glob.glob(os.path.join(HERE, 'boss', '*'))):
        if f.endswith(('.png', '.json', '.gif', '.md')) and 'before_after' not in f: cp(os.path.relpath(f, HERE), os.path.join(en, 'boss', os.path.basename(f)))
    for f in ('monolith_sheet.png', 'monolith_sheet.json', 'preview_monolith.gif'):
        if os.path.exists(os.path.join(HERE, f)): cp(f, os.path.join(en, 'monolith', f))
    for f in sorted(glob.glob(os.path.join(HERE, 'monolith_boss', '*'))):          # the monolith boss and its spat sludge
        if f.endswith(('.png', '.json', '.gif', '.md')): cp(os.path.relpath(f, HERE), os.path.join(en, 'monolith_boss', os.path.basename(f)))
    for f in sorted(glob.glob(os.path.join(HERE, '*bloater*'))):                    # the bloater
        if f.endswith(('.png', '.json', '.gif', '.md')): cp(os.path.relpath(f, HERE), os.path.join(en, 'bloater', os.path.basename(f)))
    # ---- the world: ground, walls, plants, rocks (as the nature script lays them out) and the props
    for src, dst in (('nature', 'environment'), ('props', 'props')):
        for f in sorted(glob.glob(os.path.join(HERE, src, '*'))):
            if f.endswith(('.png', '.json', '.gif', '.md')): cp(os.path.relpath(f, HERE), os.path.join(OUT, dst, os.path.basename(f)))
    # ---- previews of everything together
    for f in ('preview_scene.gif', 'preview_scene.png', 'preview_ring.png', 'preview_walk_loop.gif'):
        if os.path.exists(os.path.join(HERE, f)): cp(f, os.path.join(OUT, 'previews', f))
    cp('SPRITES_GUIDE.md', os.path.join(OUT, 'README.md'))
    # ---- zip
    zp = os.path.join(HERE, 'export', 'knight_sprites.zip')
    if os.path.exists(zp): os.remove(zp)
    with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED) as z:
        for root, _, files in os.walk(OUT):
            for f in sorted(files):
                p = os.path.join(root, f); z.write(p, os.path.relpath(p, os.path.dirname(OUT)))
        for f in sorted(glob.glob(os.path.join(HERE, 'make_*.py'))) + [os.path.join(HERE, 'README.md')]:   # and the scripts that make it
            z.write(f, os.path.join('source', os.path.basename(f)))
    n = sum(len(f) for _, _, f in os.walk(OUT))
    print('exported', n, 'files to', OUT, 'and', zp, '(%.1f MB)' % (os.path.getsize(zp) / 1e6))


if __name__ == '__main__':
    main()
