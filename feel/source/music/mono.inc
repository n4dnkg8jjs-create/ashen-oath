# THE MONOLITH: C# with its flat second (D) and its tritone (G), 72 bpm, three sections of 12 bars. The sections rise: C#,
# then D, then D# (each stage score plays these patterns transposed), and the pulse quickens: a beat in two, every beat,
# eighths.
tempo 72
meter 4
hall 4.0

voice bd    bdrum       vol -1   pan 0     verb 0.4
voice tp    timp        vol -2   pan 0     verb 0.4
voice tpr   timp_roll   vol -4   pan 0     verb 0.45
voice cb    bass        vol -3   pan 0.1   verb 0.45
voice cbs   bass_spic   vol -2   pan 0.1   verb 0.3
voice vt    cello_trem  vol -3   pan -0.3  verb 0.5
voice va    viola       vol -6   pan 0.3   verb 0.5
voice ch    choir_oo    vol -6   pan 0     verb 0.6 width 0.7
voice cha   choir       vol -7   pan 0     verb 0.6 width 0.8
voice lg    legno       vol -7   pan 0.35  verb 0.4
voice vib   vibes_bow   vol -10  pan 0.4   verb 0.65
voice tbn   trombone    vol -5   pan 0.25  verb 0.4
voice tub   tuba        vol -5   pan 0.15  verb 0.4
voice hn    horn        vol -4   pan -0.2  verb 0.5
voice vtr   violin_trem vol -9   pan -0.1  verb 0.5
voice gong  gong        vol -5   pan -0.2  verb 0.55
voice gs    gongscrape  vol -6   pan 0.3   verb 0.6

pat pulse1:  x/2!f x/2!mp
pat pulse2:  x/1!f x/1!mf x/1!mf x/1!mf
pat pulse3:  x/1!f x/0.5!mp x/1!mf x/0.5!mp x/1!mf
pat tim1:    _/2 C#3/2!mf
pat tim2:    _/1 C#3/1!mf _/1 C#3/0.5!mf G2/0.5!mp
pat tim3:    _/0.5 C#3/0.5!mf C#3/0.5!mp G2/0.5!mf _/0.5 C#3/0.5!mf C#3/0.5!f D3/0.5!mf
pat drone:   C#2/16!mp~
pat clus:    C#3+D3/12!pp~ _/4
pat clus2:   G3+Ab3/10!ppp~ _/6
pat voices:  C#3+D3/8!pp~ _/8
pat voicesa: C#3+D3+G3/8!mp~ _/8
pat tick:    _/0.5 C#5/0.25!mp D5/0.25 _/1 G4/0.25!p _/0.75 C#5/0.25!mp _/0.25 D5/0.25 _/0.25
pat ost:     C#2/0.5!mf^ C#2 D2 C#2 G1^ C#2 D2 C#2
pat brass:   C#2+D2/8!pp< _/8
pat tubp:    C#2/8!pp< _/8
pat shimmer: G4/8!pp _/8
pat scream:  C#5+D5/16!mp~
pat horns:   C#3+D3+G3/8!mf~ _/8
quality 4.5
