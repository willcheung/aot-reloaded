"""Offline sampler for Bells of Vesper. Uses only NumPy, SoundFile and FFmpeg."""
from functools import lru_cache
from pathlib import Path
import subprocess

import numpy as np
import soundfile as sf

from samples import NOTES

RATE = 44100
BEAT = 60 / 150
LENGTH = round(RATE * BEAT * 64 * 4)
PAN = dict(violin=-0.45, bow=-0.32, celloshort=0.39, cellolong=0.29, bass=0.16,
           horn=-0.27, bone=0.21, trumpet=0.24, tuba=0.18, harp=-0.49, wind=0.42,
           skin=-0.32, thud=0.15, snare=0.17, clash=0.38, swell=-0.34)
LEAD = dict(violin=0.103, bow=0.054, celloshort=0.048, cellolong=0.054, bass=0.04,
            horn=0.054, bone=0.041, trumpet=0.05, tuba=0.034, harp=0.03, wind=0.052,
            bassdrum=0.04, clash=0.06, cymbal=0.09, snare=0.04)


def shade(sound, curve):
    # A smooth linear-phase EQ curve given as (frequency, dB) pairs.
    hz, db = zip(*curve)
    n = len(sound)
    mag = 10 ** (np.interp(np.fft.rfftfreq(n, 1/RATE), hz, db) / 20)
    return np.fft.irfft(np.fft.rfft(sound, axis=0) * mag[:, None], n, axis=0).astype("f")


def rms(x):
    return np.sqrt(np.mean(np.square(x)))


def vowel(note, voice):
    # A pitched pulse train with a changing open vowel. Each singer has a
    # different formant scale, vibrato, breath attack and drift.
    rng = np.random.default_rng(183 + note * 17 + voice)
    t = np.arange(2 * RATE, dtype="f") / RATE
    total = np.zeros((len(t), 2), dtype="f")
    for i in range(6):
        f = 440 * 2 ** ((note-69+rng.normal(0, 0.087))/12)
        lfo = 0.004 * np.sin(2*np.pi*rng.uniform(4.5, 5.7)*t + 3*i)
        hz = f * (1.0 + lfo - 0.032*np.exp(-28*t) + 0.004*np.sin(t*8.7+i))
        phase = np.cumsum(hz, dtype="d")*(2*np.pi/RATE) + i
        # Integrate a glottal pulse to approximate the airflow cycle.
        glottis = np.sin(phase) / (1.01 - np.cos(phase))
        glottis += rng.normal(0, 0.063, len(t))
        scale = rng.normal(1.09 if note > 59 else 0.96, 0.047)
        formants = [(715, 136, 1.0), (1135, 112, 0.72), (2540, 146, 0.24),
                    (3260, 180, 0.11), (4100, 290, 0.046)]
        freq = np.fft.rfftfreq(len(t), 1/RATE)
        env = sum(g*np.exp(-0.5*((freq-c*scale)/w)**2) for c, w, g in formants)
        env += 0.51*np.exp(-freq/1146)
        out = np.fft.irfft(np.fft.rfft(glottis)*env)
        pan = i/5 * 1.44 - 0.72
        out *= np.clip((t-rng.uniform(0, 0.068))*9, 0, 1)
        total += out[:, None]*np.sqrt([1-pan, 1+pan])
    return total / rms(total)


class Orchestra:
    def __init__(self, source):
        self.source = Path(source)
        self.rand = np.random.default_rng(15418)
        self.dry = np.zeros((2, LENGTH, 2), dtype="f")
        self.send = np.zeros_like(self.dry)
        self.bar = 0

    @lru_cache(None)
    def sample(self, name, root):
        if name == "choir":
            return vowel(root, 1)
        x, sr = sf.read(self.source / f"{name}-{root}.wav", always_2d=True, dtype="float32")
        assert sr == RATE
        x = x[:RATE*5].copy()
        x -= np.mean(x, axis=0)
        if x.shape[1] == 1:
            x = x.repeat(2, axis=1)
        if name in ("trumpet", "bone", "horn"):
            x = shade(x, [(0, -8), (160, 0), (920, 0), (2400, -5), (7200, -7)])
        # Use the loudest 50 ms, preserving the instrument's natural dynamic envelope.
        energy = x[:len(x)//2205*2205].reshape(-1, 4410)
        return x / np.sqrt((energy**2).mean(axis=1).max())

    def note(self, name, at, pitch, beats, level, bus=0, *, pan=None, wet=None,
             detune=0, attack=None, release=None, bloom=0.0):
        if level <= 0:
            return
        percussion = name != "choir" and "0" in NOTES[name]
        # The CE harp uses scientific note numbers. The rest use C3 = MIDI 60.
        key = pitch + (12 if name == "harp" else 0)
        root = round(key) if name == "choir" else min(map(int, NOTES[name]), key=lambda k: abs(key-k))
        source = self.sample(name, root)
        short = name in ("bow", "celloshort", "tuba")
        if pan is None:
            pan = PAN.get(name, 0.0)
        if wet is None:
            wet = 0.79 if name == "choir" else 0.33 if percussion else 0.4 if short else 0.57
        if attack is None:
            attack = 0.002 if percussion or short else 0.02
        if release is None:
            release = 0.19 if short else 0.26 if percussion else 0.168
        rate = 2 ** ((key-root+detune+self.rand.normal(0, .027 if not percussion else .057))/12)
        duration = beats*BEAT
        n = min(round((duration+release)*RATE), int((len(source)-1)/rate))
        pos = np.arange(n)*rate
        left = pos.astype(np.int32)
        t = np.arange(n, dtype="f") / RATE
        x = source[left] + (source[left+1]-source[left])*(pos-left)[:,None]
        env = np.minimum(1, t/attack)
        env *= np.minimum(1, (n/RATE-t)/release)**1.71
        if bloom:
            env *= (1-bloom) + bloom*np.sin(np.minimum(1, t/duration)*np.pi*0.671)
        pan = np.clip(pan, -0.98, 0.98)
        section = (1.51 if percussion else 1.27 if short else 1.32 if name=="choir" else 1.)
        x *= (0.075 * section * level * env * self.rand.uniform(0.94, 1.05))[:, None]*np.sqrt([1-pan, 1+pan])
        lead = LEAD.get(name, 0.075 if name == "choir" else 0.005)
        at_seconds = (self.bar*4+at)*BEAT - lead/rate + self.rand.normal(0, .007)
        self.add(bus, at_seconds, x, wet)

    def add(self, bus, at_seconds, x, wet):
        # Wrap early attacks and late decays onto the opposite end of the loop.
        start = round(at_seconds*RATE) % LENGTH
        cut = min(len(x), LENGTH-start)
        self.dry[bus, start:start+cut] += x[:cut]
        self.send[bus, start:start+cut] += x[:cut] * wet
        if cut < len(x):
            self.dry[bus, :len(x)-cut] += x[cut:]
            self.send[bus, :len(x)-cut] += x[cut:] * wet

    def impact(self, at, strength, bus):
        t = np.arange(RATE, dtype="f") / RATE
        phase = 2*np.pi*(47*t+1.2*(1-np.exp(-t*59)))
        x = np.tanh(np.sin(phase)*1.38)
        x *= np.minimum(1, t*350) * np.exp(-t*7.8) * strength * 0.32
        self.add(bus, (self.bar*4+at)*BEAT, x[:, None], .09)

    def print_mix(self, dest):
        # Circular convolution, independent early reflections and long diffuse stereo tail.
        t=np.arange(round(3.5*RATE))/RATE
        for channel in range(2):
            ir = self.rand.normal(size=t.shape)*np.exp(-2.19*t)*np.clip((t-.026)*27,0,1)
            ir = shade(ir[:,None], [(0,-12),(265,0),(1750,0),(5800,-10),(16200,-36)])[:,0]
            ir /= np.linalg.norm(ir)
            for q in (.028,.039,.051,.064,.097):
                ir[int((q+self.rand.uniform(0,0.008))*RATE)] += self.rand.uniform(-.4,.4)
            kernel = np.fft.rfft(ir,LENGTH)
            for i in range(2):
                send = self.send[i,:,channel]*.71 + self.send[i,:,1-channel]*.29
                self.dry[i,:,channel] += .56*np.fft.irfft(np.fft.rfft(send)*kernel,LENGTH)
        for i in range(2):
            self.dry[i]=shade(self.dry[i],[(0,-60),(20,-18),(36,0),(72,1),(190,-2.5),(540,-3.3),
                                           (1000,-1.1),(2760,-.3),(5200,1.9),(11900,3.6),(21500,-10)])
            # Leave some of the attack in the center on small speakers.
            self.dry[i]=.87*self.dry[i]+.13*self.dry[i].mean(axis=1)[:,None]
        # Both mixes ride the same compressor so a runtime swell stays in balance.
        stereo = self.dry.sum(axis=0)
        window = 882
        power = np.square(stereo).mean(axis=1).reshape(-1,window).mean(axis=1)
        gain = (np.sqrt(np.maximum(0.011, power))/.105)**-.51
        release = 1.
        for _ in range(2):
            for i, val in enumerate(gain):
                release = min(release*.952+.048, val)
                gain[i] = release
        gain = np.convolve(np.pad(gain,(7,7),mode="wrap"),np.hanning(15)/7,mode="valid")
        self.dry *= np.interp(np.arange(LENGTH), np.arange(len(gain))*window, gain, period=LENGTH)[:,None]
        envelope = np.interp(np.arange(LENGTH)/LENGTH*64,
                             [0,1,4,7.5,8,13,16,22,24,27,30,32,36,42,47,48,51,54,56,61,63.9],
                             [1,.93,.85,.89,.94,.89,1,1,.72,.62,.78,1.04,1,1,.98,.8,.72,.9,1,1.08,1])
        self.dry *= envelope[:,None]
        self.dry *= .131 / rms(self.dry.sum(axis=0))
        stems = np.tanh(self.dry*1.1)/1.1
        full = stems.sum(axis=0)
        full *= min(1., .85/np.max(np.abs(full)))
        # The standalone track is mastered directly from the floating point
        # mix, without another round of lossy encoding from the stems.
        for name, out, filename, bitrate in [
            ("strings", stems[0], Path(dest)/"strings.mp3", "160k"),
            ("brass", stems[1], Path(dest)/"brass.mp3", "160k"),
            ("", full, Path(dest)/"bells-of-vesper.mp3", "224k"),
        ]:
            print(name, "rms", round(float(rms(out)),4), "peak", round(float(abs(out).max()),4))
            subprocess.run(["ffmpeg","-loglevel","error","-y","-f","f32le","-ar",str(RATE),
                            "-ac","2","-i","-","-codec:a","libmp3lame","-b:a",bitrate,"-metadata",
                            "title=Bells of Vesper"+(" — "+name if name else ""),"-metadata","album=AoT Evolution",
                            str(filename)],input=out.astype("<f").tobytes(),check=True)
