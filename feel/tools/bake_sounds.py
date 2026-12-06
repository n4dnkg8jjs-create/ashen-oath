"""Pack sounds/*.ogg into src/sound_data.js as data URIs (the game runs from disk, where fetch() of files is refused)."""
import base64, glob, json, os
HERE = os.path.dirname(os.path.abspath(__file__)); out = {}
for f in sorted(glob.glob(os.path.join(HERE, '..', 'sounds', '*.ogg'))):
    out[os.path.splitext(os.path.basename(f))[0]] = 'data:audio/ogg;base64,' + base64.b64encode(open(f, 'rb').read()).decode()
open(os.path.join(HERE, '..', 'src', 'sound_data.js'), 'w').write('window.SOUND_DATA = ' + json.dumps(out) + ';\n')
print(len(out), 'sounds', os.path.getsize(os.path.join(HERE, '..', 'src', 'sound_data.js')) // 1024, 'KB')
