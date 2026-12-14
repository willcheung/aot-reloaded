"""Bells of Vesper. Original 64-bar battle cue in D minor, 4/4, 150 bpm.

The rhythm section carries the tune by itself. Horns, voices, answering
trumpets and the larger drums occupy a second synchronous stem.
"""
from pathlib import Path
import sys

from orchestra import Orchestra

CHORDS = {
    # Bass, cello, fifth, colour, 9th / upper neighbour, high third.
    "d": (38, 50, 57, 65, 64, 77),
    "B": (34, 46, 53, 62, 60, 74),
    "F": (29, 41, 48, 57, 55, 69),
    "C": (36, 48, 55, 64, 62, 76),
    "g": (31, 43, 50, 58, 57, 70),
    "A": (33, 45, 52, 61, 58, 73),
    "a": (33, 45, 52, 60, 58, 72),
    "E": (39, 51, 58, 67, 65, 79),
}
CHANGES = [
    "dBdCgdBA", "dBFCgBdA", "dBFCgBCA", "BgdaBCEA",
    "dBFCgBdA", "dCBFgBCA", "gdBFgBCA", "dBFCgBCA",
]
# Fanfare, rising line, answer and a quiet woodwind interlude. Durations
# are quarter notes. An explicit rest (pitch 0) is part of the phrasing.
CALL = [
    [(62,1.5),(57,.5),(62,1.5),(65,.5)],
    [(65,2.75),(62,.75),(60,.5)],
    [(57,1.5),(62,.5),(69,1),(65,1)],
    [(67,3),(64,.5),(62,.5)],
    [(58,2),(55,.75),(57,.75),(58,.5)],
    [(57,1.5),(53,.5),(57,1),(62,1)],
    [(65,1.5),(62,.5),(60,1),(58,1)],
    [(61,2.5),(0,.5),(57,.5),(61,.5)],
]
ASCENT = [
    [(62,1.5),(69,.5),(69,1.25),(67,.75)],
    [(65,1.5),(62,.5),(65,1),(69,1)],
    [(72,2.5),(69,.5),(67,.5),(65,.5)],
    [(67,3),(64,.5),(60,.5)],
    [(62,1.5),(58,.5),(62,1),(67,1)],
    [(65,2),(62,.5),(65,.5),(70,1)],
    [(69,1.5),(65,.5),(64,1),(62,1)],
    [(61,2),(57,1),(60,.5),(61,.5)],
]
ANSWER = [
    [(62,.75),(65,.75),(69,1.5),(74,1)],
    [(72,1.5),(67,.5),(64,1.5),(62,.5)],
    [(65,1.5),(62,1),(58,1),(60,.5)],
    [(57,2),(60,1),(65,1)],
    [(67,2),(62,1.5),(67,.5)],
    [(70,2.5),(69,.5),(67,.5),(65,.5)],
    [(64,1.5),(60,.5),(64,1),(67,1)],
    [(69,2.5),(64,.5),(61,.5),(57,.5)],
]
BREAK = [
    [(0,.5),(62,.5),(65,.5),(69,.5),(70,2)],
    [(67,2.5),(65,.5),(62,1)],
    [(65,1.5),(64,.5),(62,1.5),(57,.5)],
    [(60,3),(0,1)],
    [(58,1.5),(62,.5),(65,1),(69,1)],
    [(67,1.5),(64,.5),(67,1),(72,1)],
    [(70,1),(67,1),(65,1),(63,1)],
    [(64,2),(61,1),(0,1)],
]
BRIDGE = [
    [(67,3),(65,.5),(62,.5)],
    [(69,2),(65,1),(62,1)],
    [(58,1.5),(62,.5),(65,2)],
    [(60,2),(57,1),(60,1)],
    [(62,2),(67,2)],
    [(70,2),(69,1),(65,1)],
    [(67,1.5),(64,.5),(60,1),(64,1)],
    [(61,3),(57,.5),(61,.5)],
]
TURN = [(72,1.5),(67,.5),(64,1),(67,1)]


def compose(sampler):
    play = sampler.note
    for bar in range(64):
        sampler.bar = bar
        section, j = divmod(bar, 8)
        label = CHANGES[section][j]
        bass, root, fifth, third, colour, high = CHORDS[label]
        line = [CALL,ASCENT,ASCENT,BREAK,ASCENT,ANSWER,BRIDGE,ASCENT][section][j]
        if j == 6 and section in (2,7):
            line = TURN
        if bar == 63:
            line = [(69,2.5),(64,.5),(61,.5),(57,.5)]
        assert sum(length for _,length in line) == 4
        thin = section == 3 or section == 6 and j < 4
        rise = section in (2,4,5,7)
        loud = [0.85,0.93,1.01,0.57,1.06,1,0.67,1.05][section]
        pulse = loud*(0.85+0.024*j)
        rest = j == 7 and section in (0,2,3,5,6,7)
        # One expansive arc per bar under the short bows.
        play("bass",0,bass-12 if bass>=36 else bass,3.66,.97*loud,bloom=.21)
        play("cellolong",0,bass,3.68,.62*loud,attack=.095,bloom=.45)
        play("cellolong",0,fifth,3.76,.32*loud,pan=-.16,bloom=.53)
        play("violin",.03,third+12,3.68,.36*loud,pan=.27,attack=.104,bloom=.49)
        if not thin:
            play("violin",0,root+12,3.86,.34*loud,bloom=.36)
        if j in (0,3,5,7):
            play("harp",0,fifth+12,2.44,.21)
        # Syncopated low bows. The two sections dovetail in sixteenths.
        for i,degree in enumerate([0,1,2,0,1,0,2,1,0,1,2,0,0,1,3,1]):
            at = i*.25
            if rest and i >= 13:
                break
            accent = i in (0,3,6,8,11,14)
            if thin:
                if i%2 == 0 and (section == 3 or j<2 or i<10):
                    note = [root,fifth,third,fifth+12,colour,third,fifth,root+12][i//2]
                    play("harp",at,note+12,1.49,.54 if i%4==0 else .33,wet=.81)
                if j<4 and i not in (0,8):
                    continue
            if i%2==0 or i in (3,11):
                low = [bass,root,fifth,third-12][degree]
                play("celloshort",at,low,.25 if accent else .15,(.92 if accent else .53)*pulse)
            if accent or (i%2==1 and section!=0) or (i==4 and j%2):
                note = [root+12,fifth+12,third+12,colour+12][degree]
                play("bow",at,note,.19 if accent else .12,(.59 if accent else .3)*pulse,pan=-.43)
                if rise and accent:
                    play("bow",at+.016,note-12,.22,.39*pulse,pan=.32,detune=-.064)
        # The same phrase is bowed an octave up at the more exposed moments.
        at = 0
        for key,d in line:
            if key:
                long = d>=1.5
                lead = .91 if long else .75
                duration = d - (.1 if long else .047)
                if thin:
                    play("wind",at,key+12,duration,lead*.81,attack=.039,bloom=.31,wet=.77)
                    play("cellolong",at,key-12,duration,.63,pan=.11)
                else:
                    play("violin",at,key+12,duration,lead*.91,bloom=.19,pan=-.27)
                    play("violin",at+.029,key,duration,lead*.58,bloom=.14,pan=.18,detune=.037)
                    if section in (2,5,7) and long:
                        play("wind",at,key+12,duration,.31,pan=.48)
                if not thin or j>=4:
                    play("horn",at,key-12,duration,lead*1.01,1,attack=.038,pan=-.21,bloom=.37)
                    play("horn",at+.018,key-12,duration,lead*.49,1,attack=.07,pan=.26,detune=-.091)
                    if rise or j<4 or j==7:
                        play("trumpet",at,key,duration,lead*(.56 if rise else .41),1,attack=.043,
                             pan=.364,release=.125,bloom=.29)
                    if long:
                        play("bone",at+.02,key-12,duration,.44*loud,1,pan=.43,bloom=.51)
                if d<=.75 and not thin:
                    play("bow",at,key+12,duration,.4)
            at+=d
        # Short choir calls alternating with sustained vowels and low brass.
        if rise or section==0 and j in (0,2,5,6,7) or section==6 and j>3:
            for count,n in enumerate([root-12,fifth,third+12]):
                length = 3.72 if (j%2 or section==4) else 1.73
                play("choir",0,n,length,[.42,.33,.26][count],1,attack=.114,bloom=.34)
                if length<2:
                    play("choir",2.5,n,.86,.24,1,attack=.074)
            play("bone",0,root-12,2.27,.65*loud,1,bloom=.25,pan=.12)
        if not thin:
            for u in ([0,1.5,3] if j%2==0 else [0,2.75]):
                play("tuba",u,bass,.45,.61 if u==0 else .44,1)
            if j in (0,2,5) or section==5:
                for u in (0, 1.5, 2.75):
                    play("bone",u,bass,.56,.62,1,attack=.009,release=.11,pan=.39)
                    play("horn",u,root,.53,.51,1,attack=.017,release=.135,pan=-.31)
        # Orchestra left-right marching figures, with a flam on the downbeat.
        def drum(name, at, level, bus=0, trans=0, duration=1.41, **kwargs):
            play(name,at,trans,duration,level,bus,**kwargs)
        if not thin or j in (0,4,6,7):
            sampler.impact(0,.97*loud,0)
            drum("bassdrum",0,1.11*loud,0,-2,2.7,wet=.28)
            drum("thud",-.019,1.12,1,-4)
            drum("skin",.028,.51,0,-3)
            drum("timp",0,.48,1,0,1.38)
        if not thin:
            for i in ([3,6,8,11,14] if j%2==0 else [2,5,8,10,12,15]):
                if rest and i>=12:
                    break
                at=i*.25
                drum("mallet" if i%2 else "tenor",at,.67 if i in (6,8,12) else .47,0,
                     [-3,0,-5,-7,1][i%5],.77,pan=-.24 if i%2 else .41)
                if i in (6,8,12):
                    sampler.impact(at,.62,1)
                    drum("thud",at+.018,.64,1,-7)
            for at in (1,3):
                if rest and at==3:
                    continue
                drum("tap",at-.063,.26,1,-3,.71,pan=-.38)
                drum("crack",at,.79 if rise else .53,1,-4,.9,wet=.48)
                drum("snare",at+.029,.42,0,0,pan=.47)
            for i in (1,3,5,7,10,13,15):
                if rest and i>=13:
                    break
                drum("tap",i*.25,.153,1,i%4-2,.31,pan=-.24)
            if rise:
                for i in (0,3,5,6,8,9,10,11,13,14):
                    if i>10 and rest:
                        continue
                    drum("skin",i*.25+.022,.45 if i%2==0 else .24,1,2-i%3,.46,pan=-.53)
                drum("bassdrum",2,.56,1,1,.97,pan=.21)
                drum("snare",1.75,.36,1,2,.41,pan=-.29)
                drum("mallet",2.75,.67,1,-5,.69,pan=.29)
        if j==0 or rise and j==4:
            drum("clash",0,.68 if rise else .39,1,-2,5.3,wet=.56)
            drum("cymbal",0,.36 if rise else .235,0,0,4.48,wet=.65)
        if j==3 or j==7:
            drum("swell",2.32,.46 if j==7 else .22,1,-2,3.5,wet=.55)
        if j==7 and section!=7:
            for i in range(8):
                drum(["tap","snare","tenor","tap"][i%4],2+i*.25,.2+.061*i,1,-3+i%2,.54)
                if i in (2,5,7):
                    drum("skin",2.015+i*.25,.35+.054*i,0,-5)


if __name__=="__main__":
    orchestra=Orchestra(sys.argv[1])
    compose(orchestra)
    orchestra.print_mix(Path(__file__).resolve().parents[2]/"assets"/"audio")
