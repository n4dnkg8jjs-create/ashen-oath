# Music

Every track here was rendered by `tools/make_music.py` from the scores in `source/music/` with recorded instruments from
CC0 (public domain dedication) sample sets. Each licence was checked where the set is published. No attribution is
required; it is given anyway.

| instruments used | source | licence |
|---|---|---|
| cello section (sustain with vibrato, tremolo, spiccato, pizzicato), viola section (sustain, spiccato), violin section (sustain, tremolo, spiccato), solo contrabass (sustain, spiccato, pizzicato), concert harp, tuba (sustain, staccato), tenor trombone, F horn, bassoon, pipe organ (quiet manual and pedal), timpani (hits and rolls), tubular bells, bass drum (hits and rubbed), anvil, gong (hits and scrape), suspended cymbal (bowed) | Versilian Studios, **VSCO 2: Community Edition** (Sam Gossner, Simon Dalzell; sample cutting Elan Hickler/Soundemote), https://github.com/sgossner/VSCO-2-CE (master; key maps from its `SFZ` branch), http://vis.versilstudios.net/vsco-community.html | CC0 1.0 (the repository's LICENSE). Its readme asks that the samples not be sold as samples, and for credit to Versilian Studios / Sam Gossner and Ivy Audio / Simon Dalzell: given here. |
| folk harp, harpsichord (English, lute stop), bowed psaltery, Renaissance organ (8'), tubular bells, frame drum, bowed vibraphone, wine glasses | Versilian Studios, **VCSL** (Versilian Community Sample Library), https://github.com/sgossner/VCSL | CC0 1.0 (the repository's LICENSE and README) |
| the choir ("ah", "oo"): a crowd singing a held vowel | ShangusBurger (Shane Vincent, GameSoundCon 2024 walla), "CRWDSing_Ahh Vowel Sung Near F 02 ... XY-AKG214" https://freesound.org/people/ShangusBurger/sounds/763910/ and "CRWDSing_U Ooh Vowel Sung Near F 02 ... XY-AKG214" https://freesound.org/people/ShangusBurger/sounds/763894/ (HQ previews) | Creative Commons 0 (checked on each page) |
| the choir, low "oo" | Uzbazur, "Voice Choir OOOH.wav", https://freesound.org/people/Uzbazur/sounds/413713/ (HQ preview) | Creative Commons 0 (checked on the page) |

What was done to them: trimmed at the note's start, matched in loudness, pitched from the nearest sampled note (most sets
are sampled every two or three semitones; nothing is moved further than that except a few percussion notes), held notes
extended past the take by crossfaded grains of its own sustain, released, panned, placed in a generated stone hall
(convolution), then each track equalised, gently compressed and limited to about -14 LUFS with true peaks under -1 dBTP.
The crowd's vowel (sung by ear, about 20 cents sharp) is measured and retuned. There is no col legno in these sets: the
"wood of the bow" ticks are the violins' and violas' spiccato cut to their first 70 ms and high-passed.

To rebuild: fetch the sets as listed (only the folders the instruments above use are needed) into `DL/vsco`, `DL/sfz`
(the SFZ branch's `.sfz` files), `DL/vcsl` and `DL/fs` (`763910.mp3`, `763894.mp3`, `413713.mp3`), then
`python3 -I tools/make_music.py render DL`.
