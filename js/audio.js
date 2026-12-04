/*!
 * P5Audio v1.0.0 - procedural soundtrack + sound-effect engine (Web Audio API).
 *
 * Everything is synthesized in real time: no audio files, no network, no worklets.
 * Plain <script> (no modules, no build step); exposes exactly one global: window.P5Audio.
 *
 *   P5Audio.unlock()                          call from a user gesture (creates / resumes the AudioContext)
 *   P5Audio.playTrack(name, { fade })         'menu' | 'case1' | 'case2' | 'case7' | 'finale'
 *   P5Audio.stopTrack({ fade })
 *   P5Audio.currentTrack()
 *   P5Audio.sfx(name, { gain, when, pan })
 *   P5Audio.duck(seconds, depth)
 *   P5Audio.setMusicVolume(v) / setSfxVolume(v) / setMuted(b) / isMuted()
 *   P5Audio.renderOffline(track, seconds)     -> Promise<{ peak, rms, nan, bars, ... }>   (offline, no unlock needed)
 *   P5Audio.renderSfxOffline(name)            -> Promise<{ peak, rms, duration, nan }>
 *   P5Audio.debug()                           (extra) internal state for diagnostics
 *
 * The two offline renders never reject: an unknown name or a failed render resolves with
 * { error: '...', peak: 0, rms: 0, nan: false } instead. renderSfxOffline measures the sound after a
 * 0.3 s silent lead-in, because the limiter needs about 50 ms to open at context start.
 *
 * Signal flow:
 *   track session -> musicBus -> duck -> musicVol --+
 *   one-shot sfx  -> sfxBus  -> sfxVol -------------+-> master -> limiter -> post -> mute -> destination
 *   sends         -> reverb (generated impulse) ----+
 *
 * All music is original: generic jazz harmony (minor-9th vamps, ii-V-I, 13th chords) only.
 */
(function (global) {
  'use strict';

  /* ==================================================================== utils */

  var NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var hasOwn = Object.prototype.hasOwnProperty;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function r4(x) { return Math.round(x * 10000) / 10000; }

  // deterministic xorshift32 (keeps offline renders repeatable)
  var _seed = 0x1234567;
  function reseed(n) { _seed = (n | 0) || 0x1234567; }
  function rnd() {
    _seed ^= _seed << 13; _seed ^= _seed >>> 17; _seed ^= _seed << 5;
    return ((_seed >>> 0) % 1000003) / 1000003;
  }

  function noteToMidi(name) {
    var m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    if (!m) throw new Error('bad note: ' + name);
    return NOTE_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (parseInt(m[3], 10) + 1) * 12;
  }

  /* ============================================================ chord handling */

  // up = guide tones + extensions stacked for voicing; third/fifth/sev are used by the bass degrees
  var CHORDS = {
    'm9':    { up: [3, 10, 14],     third: 3, fifth: 7, sev: 10 },
    'm11':   { up: [3, 10, 14, 17], third: 3, fifth: 7, sev: 10 },
    '9':     { up: [4, 10, 14],     third: 4, fifth: 7, sev: 10 },
    '13':    { up: [4, 10, 14, 21], third: 4, fifth: 7, sev: 10 },
    'maj9':  { up: [4, 11, 14],     third: 4, fifth: 7, sev: 11 },
    '7#9':   { up: [4, 10, 15],     third: 4, fifth: 7, sev: 10 },
    '7b9':   { up: [4, 10, 13],     third: 4, fifth: 7, sev: 10 },
    '7alt':  { up: [4, 10, 15, 20], third: 4, fifth: 7, sev: 10 },
    '7#5':   { up: [4, 8, 10, 14],  third: 4, fifth: 8, sev: 10 },
    '13sus': { up: [5, 10, 14, 21], third: 5, fifth: 7, sev: 10 },
    '7sus':  { up: [5, 10, 14],     third: 5, fifth: 7, sev: 10 },
    'm7b5':  { up: [3, 6, 10],      third: 3, fifth: 6, sev: 10 },
    'm6':    { up: [3, 9, 14],      third: 3, fifth: 7, sev: 9 },
    '6/9':   { up: [4, 9, 14],      third: 4, fifth: 7, sev: 9 },
    'mMaj9': { up: [3, 11, 14],     third: 3, fifth: 7, sev: 11 },
    '7b13':  { up: [4, 10, 20],     third: 4, fifth: 7, sev: 10 },
    '7':     { up: [4, 7, 10],      third: 4, fifth: 7, sev: 10 },
    'm7':    { up: [3, 7, 10],      third: 3, fifth: 7, sev: 10 },
    'maj7':  { up: [4, 7, 11],      third: 4, fifth: 7, sev: 11 },
    'm':     { up: [3, 7],          third: 3, fifth: 7, sev: 10 },
    '':      { up: [4, 7],          third: 4, fifth: 7, sev: 10 }
  };

  function parseChord(sym) {
    var m = /^([A-G])([#b]?)(.*)$/.exec(sym);
    if (!m) throw new Error('bad chord: ' + sym);
    var q = CHORDS[m[3]];
    if (!q) throw new Error('bad chord quality: ' + sym);
    var root = (NOTE_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
    return { sym: sym, root: root, up: q.up, third: q.third, fifth: q.fifth, sev: q.sev };
  }

  // lowest midi note >= lo with the given pitch class
  function pcAt(pc, lo) { return lo + ((pc - lo) % 12 + 12) % 12; }

  // close, rootless voicing: stack guide tones + extensions upward, pick the inversion nearest `target`
  function voiceChord(ch, target) {
    var pcs = [], i, best = null;
    for (i = 0; i < ch.up.length; i++) pcs.push((ch.root + ch.up[i]) % 12);
    for (var base = 40; base <= 76; base += 12) {
      var prev = pcAt(pcs[0], base), notes = [prev], sum = prev;
      for (i = 1; i < pcs.length; i++) {
        var n = pcAt(pcs[i], prev + 3);
        notes.push(n); sum += n; prev = n;
      }
      var mean = sum / notes.length;
      var score = Math.abs(mean - target) + (mean < target ? 0.05 : 0);
      if (!best || score < best.score) best = { notes: notes, score: score };
    }
    return best.notes;
  }

  // brass melody harmonisation: chord tones a third or more below the top note
  function harmonize(top, ch, n) {
    var pcs = [ch.root, (ch.root + ch.fifth) % 12], i, prev = top, notes = [top];
    for (i = 0; i < ch.up.length; i++) pcs.push((ch.root + ch.up[i]) % 12);
    for (i = 1; i < n; i++) {
      var c = prev - 3;
      while (c > 36 && pcs.indexOf(((c % 12) + 12) % 12) === -1) c--;
      notes.push(c); prev = c;
    }
    return notes;
  }

  function approachNote(pc, base, lo) {
    var n = pcAt(pc, lo);
    while (n < base - 5) n += 12;
    while (n > base + 6) n -= 12;
    return n;
  }

  // bass degree -> midi.  R root, f fifth, t third, s seventh, o octave, n ninth, S sixth, d flat-five,
  // a / b = chromatic approach to the NEXT bar's root from below / above
  function bassMidi(ch, nx, deg, lo) {
    var base = pcAt(ch.root, lo);
    switch (deg) {
      case 'R': return base;
      case 'f': return base + ch.fifth;
      case 't': return base + ch.third;
      case 's': return base + ch.sev;
      case 'o': return base + 12;
      case 'n': return base + 14;
      case 'S': return base + 9;
      case 'd': return base + 6;
      case 'a': return approachNote((nx.root + 11) % 12, base, lo);
      case 'b': return approachNote((nx.root + 1) % 12, base, lo);
    }
    throw new Error('bad bass degree: ' + deg);
  }

  /* ================================================================ music data
   * Pattern notation (all steps are 16th notes, 0..15; odd steps are swung):
   *   drums   16-char strings per voice: k kick, s snare, g ghost snare, h hat ('O' = open), r rim, x shaker
   *           chars: x normal, X accent, o soft, g ghost, - medium, . rest
   *   fills   16-char strings: s / S snare, g ghost, 1 2 3 toms; they replace the snare on fill bars
   *   bass    "step DEG len[+|-]"      e.g. "0R3 3R1 6o2 8f1 10R3 14a2"
   *   keys    "step:len:vel"           chord of the bar, voiced around the middle register
   *   brass   "step:len:vel[:swell]"   chord stabs
   *   brassMel / lead  "step:NOTE:len[:vel]"
   */

  var VEL = { x: 0.85, X: 1, o: 0.65, g: 0.3, '-': 0.5 };

  var M_BASS_A = ['0R3 3R1 6o2 8f1 10R3 14a2', '0R3 3R1 6R2 8f1 10o2 13f1 14a2',
                  '0R3 3R1 6o2 8f1 10R3 14a2', '0R3 3R1 6R2 8f1 10R2 12s1 14a2'];
  var C1_BASS_A = ['0R2 3R1 4o1 6R2 8f1 10o1 11R1 14a2', '0R2 3R1 4o1 6R2 8f1 10t1 11f1 14a2',
                   '0R2 3R1 4o1 6R2 8f1 10o1 11R1 14a2', '0R2 3R1 4o1 6R2 8f1 10t1 11f1 14a2'];
  var C2_BASS_A = ['0R3 3R1 6o2 8f1 10R2 12o1 14a2', '0R2 3R1 4o1 6R2 8f1 10o1 11f1 12R2 14a2',
                   '0R3 3R1 6o2 8t1 10R2 12f1 14a2', '0R2 3R1 4o1 6R2 8t2 10R1 11t1 12f2 14a2',
                   '0R3 3R1 6o2 8f1 10R3 14a2', '0R2 3R1 4o1 6R2 8f1 10o2 12R1 14a2',
                   '0R3 3R1 6R2 8f1 10o2 13f1 14a2', '0R2 3R1 4R1 6o2 8f1 10t1 11f1 12R2 14a2'];
  var C7_BASS_A = ['0R2 3R1 6R2 8t1 10f1 12d1 14f2', '0R2 3R1 6R2 8t1 10f1 12d1 13f1 14a2',
                   '0R2 3R1 6R2 8t1 10f1 12d1 14f2', '0R2 3R1 6R2 8t1 10f1 12d1 13f1 14a2',
                   '0R2 3R1 6R2 8t1 10f1 12d1 14f2', '0R2 3R1 6R2 8t1 10f1 12d1 13f1 14a2',
                   '0R2 3R1 6R2 8t1 10f1 12d1 14f2', '0R2 3R1 6R2 8t1 10f1 12d1 13f1 14a2'];
  var F_BASS_A = ['0R2 3R1 4R1 6o1 8R2 10f1 11R1 12o1 14a2', '0R2 3R1 4R1 6R2 8f1 10o1 11f1 12R2 14a2',
                  '0R2 3R1 4R1 6o1 8R2 10f1 11R1 12o1 14a2', '0R2 3R1 4R1 6R2 8f1 10o1 11f1 12R2 14a2',
                  '0R2 3R1 4R1 6o1 8R2 10f1 11R1 12o1 14a2', '0R2 3R1 4R1 6R2 8f1 10o1 11f1 12R2 14a2',
                  '0R2 3R1 4R1 6o1 8R2 10f1 11R1 12o1 14a2', '0R2 3R1 4R1 6o1 8R2 10f1 11R1 12t1 14a2'];
  var F_BASS_B = ['0R2 2R1 4t2 6f2 8R2 10s2 12f2 14a2', '0R2 2R1 4t2 6f2 8R2 10s2 12f2 14a2',
                  '0R2 2R1 4t2 6f2 8R2 10s2 12f2 14a2', '0R2 2R1 4t2 6f2 8R2 10s2 12f2 14a2',
                  '0R2 2R1 4t2 6f2 8R2 10s2 12f2 14a2', '0R2 2R1 4t2 6f2 8R2 10s2 12f2 14a2',
                  '0R2 2R1 4f2 6s2 8R2 10n2 12f2 14a2', '0R3 3R1 4t2 6f2 8R2 10s2 12t2 14a2'];

  var TRACKS = {

    /* ---- menu: 98 BPM, D minor, laid-back Dm9 / G13 vamp ------------------------------------ */
    menu: {
      bpm: 98, swing: 0.60, key: 'D minor', leadType: 'vibe',
      chords: ['Dm9', 'G13', 'Dm9', 'G13', 'Dm9', 'G13', 'Dm9', 'G13',
               'Bbmaj9', 'A7alt', 'Dm9', 'G13', 'Dm9', 'G13', 'Dm9', 'G13'],
      sections: [
        { name: 'a1', bars: 4, drums: 'light', keys: 'compA', bass: M_BASS_A },
        { name: 'a2', bars: 4, drums: 'light', keys: 'compA', bass: M_BASS_A,
          lead: ['2:A4:2 4:C5:2 7:E5:1 8:D5:6',
                 '2:B4:2 4:A4:2 6:G4:2 8:E5:6',
                 '2:F5:2 4:E5:2 7:C5:1 8:A4:6',
                 '0:B4:4 6:A4:2 8:G4:6'] },
        { name: 'b', bars: 4, drums: 'groove', keys: 'compB', pad: 0.5,
          bass: ['0R3 3R1 6R2 8f1 10o2 12t1 14a2', '0R3 4R1 6o1 8f1 10R2 12b1 14a2',
                 '0R3 3R1 6o2 8f1 10R3 14a2', '0R3 3R1 6R2 8f1 10o2 13f1 14a2'],
          lead: ['0:D5:3 4:F5:3 7:A5:1 8:G5:4 12:F5:2 14:D5:2',
                 '0:C#5:3 4:E5:2 6:G5:2 8:Bb5:4 12:A5:2 14:G5:2',
                 '0:F5:4 6:E5:2 8:C5:4 12:A4:4',
                 '0:B4:3 3:D5:1 4:E5:4 10:D5:2 12:B4:4'] },
        { name: 'a3', bars: 4, drums: 'groove2', keys: 'compA',
          bass: ['0R3 3R1 6o2 8f1 10R3 14a2', '0R3 3R1 6R2 8f1 10o2 13f1 14a2',
                 '0R3 3R1 6o2 8f1 10R3 14a2', '0R3 3R1 6R2 8f1 10o2 12t2 14s2'],
          brass: [null, '10:1.5:0.75 14:1.5:0.7', null, '0:1:0.85 6:1:0.7 12:2:0.85'],
          lead: ['0:E5:3 3:F5:1 4:E5:2 6:C5:2 8:A4:6',
                 '2:D5:2 4:B4:2 7:A4:1 8:G4:5 14:A4:2',
                 '0:D5:3 3:E5:1 4:F5:2 6:A5:2 8:E5:6',
                 '2:D5:2 4:B4:2 6:A4:2 8:G4:4 12:A4:1 13:B4:1 14:C5:1 15:D5:1'] }
      ],
      drums: {
        light:   { k: 'x.....x...x.....', s: '', g: '..........g.g...', h: 'x.x.x.x.x.x.x.x.', r: '....x.......x...' },
        groove:  { k: 'x.....x...x..x..', s: '....x.......x...', g: '..g.......g.g...', h: 'x.x.x.x.x.x.x.O.' },
        groove2: { k: 'x.....x...x..x..', s: '....x.......x...', g: '..g.......g.g.g.', h: 'x.x.x.x.x.x.x.O.', x: 'g.x.g.x.g.x.g.x.' }
      },
      fills: { small: '....s.......s.ss', big: '....s.....s.s.s.ss' },
      fillBars: { 3: 'small', 7: 'big', 11: 'small', 15: 'big' },
      crashBars: [8],
      keys: { compA: '0:5:0.7 6:2:0.5 10:5:0.6', compB: '0:3:0.75 3:2:0.5 6:3:0.65 10:2:0.5 12:3:0.7' }
    },

    /* ---- case1: 112 BPM, E minor, cheeky and bouncy ----------------------------------------- */
    case1: {
      bpm: 112, swing: 0.58, key: 'E minor', leadType: 'synth', gain: 0.88,
      chords: ['Em9', 'A13', 'Em9', 'A13', 'Em9', 'A13', 'Em9', 'A13',
               'Cmaj9', 'Cmaj9', 'B7#9', 'B7#9', 'Em9', 'Em9', 'A13', 'A13'],
      sections: [
        { name: 'a1', bars: 4, drums: 'b1', keys: 'chick', bass: C1_BASS_A },
        { name: 'a2', bars: 4, drums: 'b2', keys: 'chick', bass: C1_BASS_A,
          brass: ['0:1:0.9 6:1.5:0.8', '3:1:0.7 10:1.5:0.85 14:1:0.7', '0:1:0.9 6:1.5:0.8 12:1:0.7', '3:1:0.7 6:1:0.75 10:2:0.9'],
          lead: ['0:B4:2 3:D5:1 4:E5:2 7:D5:1 8:B4:2 11:G4:1 12:A4:3',
                 '0:G4:2 3:A4:1 4:B4:2 6:C#5:2 8:E5:3 12:F#5:1 13:E5:1 14:C#5:2',
                 '0:B4:2 3:D5:1 4:E5:2 7:G5:1 8:F#5:2 11:E5:1 12:D5:3',
                 '0:E5:3 4:C#5:2 6:B4:2 8:A4:4 14:G4:2'] },
        { name: 'b1', bars: 4, drums: 'b2', keys: 'chick2',
          bass: ['0R4 4t4 8f4 12s4', '0R4 4t4 8f4 12s2 14a2', '0R4 4t4 8f4 12s4', '0R4 4t4 8f4 12s2 14a2'],
          lead: ['0:G4:3 4:B4:3 8:D5:2 10:E5:2 12:G5:4',
                 '0:E5:2 3:D5:1 4:B4:2 6:G4:2 8:A4:3 11:B4:1 12:D5:4',
                 '0:D#5:3 4:F#5:3 8:A5:2 10:D6:2 12:C6:2 14:B5:2',
                 '0:B5:2 2:A5:2 4:F#5:2 6:D#5:2 8:B4:3 12:D#5:1 13:F#5:1 14:A5:1 15:B5:1'] },
        { name: 'b2', bars: 4, drums: 'b3', keys: 'chick',
          bass: ['0R4 4t4 8f4 12s4', '0R4 4t4 8f4 12s2 14a2', '0R3 3R1 4t4 8f3 11f1 12s4', '0R2 3R1 4t2 6f2 8R2 10s2 12t2 14a2'],
          brass: ['0:1:0.9 3:1:0.7 6:2:0.85', '10:1:0.7 14:1.5:0.8', '0:1.5:0.9 6:1:0.75 10:1.5:0.85', '0:1:0.9 3:1:0.8 6:1:0.85 12:2:1'],
          lead: ['0:E5:6 8:D5:2 10:B4:2 12:G4:4',
                 '0:A4:2 2:B4:2 4:D5:2 6:E5:2 8:G5:4 12:F#5:2 14:E5:2',
                 '0:F#5:3 4:E5:3 8:C#5:3 12:B4:3',
                 '0:A4:2 2:C#5:2 4:E5:2 6:G5:2 8:A5:3 11:G5:1 12:E5:2 14:C#5:2'] }
      ],
      drums: {
        b1: { k: 'x.....x...x.....', s: '....x.......x...', g: '..........g..g..', h: 'x.x.x.x.x.x.x.x.' },
        b2: { k: 'x..x..x...x..x..', s: '....x.......x...', g: '.......g..g....g', h: 'x.x.x.xxx.x.x.O.' },
        b3: { k: 'x..x..x...x.x...', s: '....x.......x...', g: '.......g..g..g.g', h: 'x.x.x.xxx.x.x.O.', x: 'g.x.g.x.g.x.g.x.' }
      },
      fills: { small: '....s.......s.ss', big: '....s..s.s..s.ss' },
      fillBars: { 3: 'small', 7: 'big', 11: 'small', 15: 'big' },
      crashBars: [0, 8],
      keys: { chick: '0:2:0.8 3:1:0.6 6:2:0.7 10:1:0.6 11:1:0.6 14:2:0.75', chick2: '0:3:0.8 6:2:0.6 8:2:0.7 12:3:0.7' }
    },

    /* ---- case2: 104 BPM, G major colour, playful and light --------------------------------- */
    case2: {
      bpm: 104, swing: 0.60, key: 'G major', leadType: 'vibe', gain: 0.9,
      chords: ['Gmaj9', 'Gmaj9', 'E7#9', 'E7#9', 'Am9', 'Am9', 'D13', 'D13',
               'Gmaj9', 'Gmaj9', 'E7#9', 'E7#9', 'Am9', 'Am9', 'D13', 'D13',
               'Cmaj9', 'Cm9', 'Gmaj9', 'E7#9', 'Am9', 'D13', 'Gmaj9', 'D13'],
      sections: [
        { name: 'a1', bars: 8, drums: 'l1', keys: 'comp', bass: C2_BASS_A,
          lead: ['0:B4:2 2:D5:2 4:E5:2 6:F#5:2 8:A5:3 11:F#5:1 12:E5:4',
                 '0:D5:2 3:E5:1 4:D5:2 6:B4:2 8:A4:4 12:B4:2 14:D5:2',
                 '0:G5:3 4:F#5:1 6:E5:2 8:G#5:4 12:F#5:2 14:E5:2',
                 '0:D5:3 4:B4:2 6:G#4:2 8:B4:2 10:D5:2 12:E5:4',
                 '0:C5:2 2:E5:2 4:G5:2 6:B5:2 8:A5:3 11:G5:1 12:E5:4',
                 '0:G5:2 3:E5:1 4:C5:2 6:B4:2 8:A4:4 12:C5:2 14:E5:2',
                 '0:F#5:3 4:E5:3 8:C5:2 10:B4:2 12:A4:4',
                 '0:B4:2 2:C5:2 4:D5:2 6:E5:2 8:F#5:2 10:A5:2 12:C6:3 15:A5:1'] },
        { name: 'a2', bars: 8, drums: 'l2', keys: 'comp', bass: C2_BASS_A,
          brass: ['6:1:0.7 14:1.5:0.75', '3:1:0.6', '0:1.5:0.8 10:1:0.7', '6:1:0.7',
                  '6:1:0.7 14:1.5:0.75', '3:1:0.6', '0:1.5:0.8 10:1:0.7', '6:1:0.7 12:2:0.85'],
          lead: ['2:D5:1 3:E5:1 4:F#5:2 6:A5:2 8:B5:4 14:A5:2',
                 '0:F#5:2 2:E5:2 4:D5:2 6:B4:2 8:D5:6',
                 '0:G#5:2 2:B5:2 4:G5:2 6:E5:2 8:D5:4 12:E5:2 14:G5:2',
                 '0:G#5:3 3:A5:1 4:G#5:2 6:E5:2 8:B4:4 12:D5:1 13:E5:1 14:G#5:1 15:B5:1',
                 '0:C6:3 4:B5:2 6:G5:2 8:E5:4 12:G5:2 14:A5:2',
                 '0:B5:2 2:A5:2 4:G5:2 6:E5:2 8:C5:3 11:E5:1 12:A5:4',
                 '0:A5:3 4:F#5:2 6:E5:2 8:C5:3 12:B4:3',
                 '0:E5:2 2:F#5:2 4:A5:2 6:C6:2 8:E6:3 11:D6:1 12:A5:4'] },
        { name: 'b', bars: 8, drums: 'l3', keys: 'compB', pad: 0.4,
          bass: ['0R3 3R1 4t4 8f3 11f1 12s4', '0R4 4t4 8f4 12s2 14a2', '0R3 3R1 4t4 8f3 11f1 12s4', '0R4 4t4 8f4 12s2 14a2',
                 '0R4 4t4 8f4 12s4', '0R3 3R1 4t4 8f3 11f1 12s4', '0R4 4t4 8f4 12s4', '0R4 4t4 8f4 12s2 14a2'],
          lead: ['0:E5:2 3:G5:1 4:B5:2 7:D6:1 8:B5:4 12:G5:4',
                 '0:Eb5:3 4:G5:3 8:Bb5:3 12:D6:2 14:Bb5:2',
                 '0:B5:4 6:A5:2 8:F#5:4 12:D5:4',
                 '0:G5:2 2:G#5:2 4:B5:2 6:D6:2 8:E6:4 12:D6:2 14:B5:2',
                 '0:C6:2 2:B5:2 4:A5:2 6:G5:2 8:E5:4',
                 '0:F#5:2 2:A5:2 4:C6:2 6:E6:2 8:D6:4 12:C6:2 14:A5:2',
                 '0:G5:3 4:B5:3 8:D6:6',
                 '0:C6:2 2:A5:2 4:F#5:2 6:E5:2 8:D5:2 10:F#5:2 12:A5:2 14:C6:2'] }
      ],
      drums: {
        l1: { k: 'x.....x...x.....', s: '', g: '..............g.', h: 'x.x.x.x.x.x.x.x.', r: '....x.......x...' },
        l2: { k: 'x.....x...x..x..', s: '', g: '..........g...g.', h: 'x.x.x.x.x.x.x.O.', r: '....x.......x...', x: 'g.x.g.x.g.x.g.x.' },
        l3: { k: 'x..x..x...x.....', s: '....x.......x...', g: '.......g..g....g', h: 'x.x.x.x.x.x.x.O.', r: '....x.......x...', x: 'g.x.g.x.g.x.g.x.' }
      },
      fills: { small: '....s.......s.ss', big: '....s.....s.s.s.ss' },
      fillBars: { 7: 'small', 15: 'big', 23: 'big' },
      crashBars: [8, 16],
      keys: { comp: '0:3:0.7 6:2:0.55 10:4:0.6', compB: '0:2:0.75 3:1:0.55 6:2:0.65 10:2:0.6 14:2:0.7' }
    },

    /* ---- case7: 118 BPM, C minor, sneaky and dark ------------------------------------------- */
    case7: {
      bpm: 118, swing: 0.58, key: 'C minor', leadType: 'synth', brassLow: true,
      chords: ['Cm9', 'Cm9', 'Fm9', 'Fm9', 'Cm9', 'Cm9', 'Fm9', 'Fm9',
               'Cm9', 'Cm9', 'Fm9', 'Fm9', 'Cm9', 'Cm9', 'Fm9', 'Fm9',
               'Dm7b5', 'Dm7b5', 'G7alt', 'G7alt', 'Dm7b5', 'G7alt', 'Cm9', 'G7alt'],
      sections: [
        { name: 'a1', bars: 8, drums: 's1', keys: 'dark', pad: 0.5, bass: C7_BASS_A },
        { name: 'a2', bars: 8, drums: 's2', keys: 'dark', pad: 0.5, bass: C7_BASS_A,
          brass: ['0:2:0.9 10:1:0.7', '6:1:0.7 14:1.5:0.75', '0:2:0.9 10:1:0.7', '6:1:0.7 12:2:0.8',
                  '0:2:0.9 3:1:0.7 10:1:0.75', '6:1:0.7 14:1.5:0.75', '0:2:0.9 10:1:0.7', '0:2:0.85 6:1:0.75 12:4:0.9'],
          lead: ['0:G4:2 3:Bb4:1 4:C5:2 7:D5:1 8:Eb5:4 14:D5:2',
                 '0:C5:3 4:Bb4:2 6:G4:2 8:Ab4:3 11:G4:1 12:F4:4',
                 '0:Ab4:2 3:C5:1 4:Eb5:2 7:F5:1 8:G5:4 14:F5:2',
                 '0:Eb5:3 4:C5:2 6:Ab4:2 8:G4:6',
                 '0:G4:2 3:Bb4:1 4:C5:2 7:D5:1 8:Eb5:3 11:F5:1 12:G5:4',
                 '0:F#5:2 3:G5:1 4:Bb5:2 6:G5:2 8:Eb5:3 12:D5:2 14:C5:2',
                 '0:Ab4:2 3:C5:1 4:Eb5:2 7:F5:1 8:G5:3 11:Ab5:1 12:Bb5:4',
                 '0:C6:3 4:Bb5:2 6:Ab5:2 8:G5:4 12:F5:2 14:Eb5:2'] },
        { name: 'b', bars: 8, drums: 's3', keys: 'dark2', pad: 0.6,
          bass: ['0R2 3R1 4R2 6d1 8R2 11t1 12d2 14a2', '0R2 3R1 4R2 6d1 8R2 11t1 12d2 14a2',
                 '0R2 3R1 4R2 6t1 8R2 11f1 12d2 14a2', '0R2 3R1 4R2 6t1 8R2 11f1 12d2 14a2',
                 '0R2 3R1 4R2 6d1 8R2 11t1 12d2 14a2', '0R2 3R1 4R2 6t1 8R2 11f1 12d2 14a2',
                 '0R2 3R1 6R2 8t1 10f1 12d1 14f2', '0R2 3R1 6R2 8t1 10f1 12d1 13f1 14a2'],
          brass: ['0:3:0.8 8:6:0.85:swell', '0:3:0.8 8:6:0.85:swell', '0:3:0.8 8:6:0.85:swell', '0:3:0.8 8:6:0.9:swell',
                  '0:2:0.85 6:2:0.8 12:4:0.9:swell', '0:2:0.85 6:2:0.8 12:4:0.95:swell', '0:3:0.9 10:1:0.75', '0:2:0.9 6:1:0.8 12:2:0.9'],
          lead: ['0:F5:6 8:Ab5:6 14:G5:2',
                 '0:F5:4 6:Eb5:2 8:D5:6 14:C5:2',
                 '0:B4:4 6:D5:2 8:F5:6 14:Eb5:2',
                 '0:Ab5:6 8:G5:4 12:F5:2 14:D5:2',
                 '0:C5:3 3:D5:1 4:F5:2 6:Ab5:2 8:C6:6',
                 '0:B5:3 3:Ab5:1 4:G5:2 6:F5:2 8:D5:2 10:B4:2 12:Ab4:2 14:G4:2',
                 '0:G4:8 8:Eb5:4 12:D5:4',
                 '0:C5:4 6:B4:2 8:Bb4:4 12:G4:4'] }
      ],
      drums: {
        s1: { k: 'x.....x...x.....', s: '', g: '..............g.', h: 'x.x.x.x.x.x.x.x.', r: '....x..x..x.x...' },
        s2: { k: 'x..x..x...x.....', s: '', g: '..g....g..g....g', h: 'x.x.x.x.x.x.x.O.', r: '....x..x..x.x...' },
        s3: { k: 'x..x..x...x.x...', s: '....x.......x...', g: '..g....g..g..g.g', h: 'x.x.x.x.x.x.x.O.' }
      },
      fills: { small: '....s.......s.ss', big: '....s..s.s..s.ss' },
      fillBars: { 3: 'small', 7: 'big', 11: 'small', 15: 'big', 23: 'big' },
      crashBars: [8],
      keys: { dark: '0:3:0.6 10:2:0.5', dark2: '0:2:0.7 3:1:0.5 6:2:0.6 10:2:0.55 14:1:0.5' }
    },

    /* ---- finale: 126 BPM, D major, triumphant ------------------------------------------------ */
    finale: {
      bpm: 126, swing: 0.58, key: 'D major', leadType: 'vibe', gain: 0.9,
      chords: ['Dmaj9', 'Dmaj9', 'Bm9', 'Bm9', 'Gmaj9', 'Gmaj9', 'A13', 'A13',
               'Dmaj9', 'Dmaj9', 'Bm9', 'Bm9', 'Gmaj9', 'Gmaj9', 'A13', 'A13',
               'Em9', 'A13', 'F#m9', 'Bm9', 'Gmaj9', 'Gmaj9', 'A13sus', 'A13'],
      sections: [
        { name: 'a1', bars: 8, drums: 'f1', keys: 'drive', bass: F_BASS_A,
          brassMel: ['0:F#5:3 4:A5:3 8:F#5:2 10:E5:2 12:D5:3 15:E5:1',
                     '0:F#5:3 4:A5:3 8:B5:2 10:A5:2 12:F#5:4',
                     '0:D5:3 4:F#5:3 8:A5:2 10:F#5:2 12:E5:3 15:D5:1',
                     '0:E5:3 4:F#5:3 8:A5:3 12:C#6:4',
                     '0:B5:3 4:A5:3 8:F#5:2 10:D5:2 12:E5:3 15:F#5:1',
                     '0:G5:3 4:B5:3 8:D6:3 12:B5:4',
                     '0:C#6:3 4:B5:3 8:A5:2 10:G5:2 12:F#5:3 15:E5:1',
                     '0:F#5:2 2:G5:2 4:A5:2 6:B5:2 8:C#6:3 12:E6:4'] },
        { name: 'a2', bars: 8, drums: 'f2', keys: 'drive', bass: F_BASS_A,
          brass: [null, null, null, '14:1.5:0.8', null, null, null, '6:1:0.8 12:2:0.9'],
          brassMel: ['0:A5:2 3:F#5:1 4:A5:3 8:D6:3 12:C#6:2 14:A5:2',
                     '0:B5:3 4:A5:2 6:F#5:2 8:E5:2 10:F#5:2 12:A5:4',
                     '0:F#5:2 3:A5:1 4:B5:3 8:D6:3 12:C#6:2 14:B5:2',
                     '0:A5:3 4:F#5:2 6:E5:2 8:D5:3 12:E5:2 14:F#5:2',
                     '0:B5:2 3:A5:1 4:G5:2 6:F#5:2 8:E5:2 10:G5:2 12:B5:3 15:A5:1',
                     '0:G5:2 2:B5:2 4:D6:2 6:E6:2 8:D6:3 12:B5:4',
                     '0:C#6:3 4:E6:3 8:C#6:2 10:B5:2 12:A5:3 15:G5:1',
                     '0:A5:2 2:B5:2 4:C#6:2 6:E6:2 8:C#6:2 10:E6:2 12:A5:4'] },
        { name: 'b', bars: 8, drums: 'f3', keys: 'drive2', pad: 0.4, bass: F_BASS_B,
          lead: ['0:B4:8 8:D5:8', '0:C#5:8 8:E5:8', '0:C#5:8 8:A4:8', '0:D5:8 8:F#5:8',
                 '0:B4:8 8:D5:8', '0:G4:8 8:B4:4 12:D5:4', '0:D5:8 8:G5:8', '0:E5:8 8:C#5:4 12:A4:4'],
          brassMel: ['0:G5:3 4:B5:3 8:E6:3 12:D6:3 14:B5:2',
                     '0:C#6:3 4:B5:3 8:A5:3 12:G5:2 14:F#5:2',
                     '0:A5:3 4:G#5:3 8:F#5:2 10:E5:2 12:C#5:3 15:E5:1',
                     '0:F#5:3 4:A5:3 8:C#6:3 12:B5:4',
                     '0:D6:3 4:B5:3 8:G5:2 10:A5:2 12:B5:4',
                     '0:D6:2 2:C#6:2 4:B5:2 6:A5:2 8:G5:2 10:F#5:2 12:E5:2 14:F#5:2',
                     '0:G5:4 4:A5:4 8:D6:4 12:C#6:4',
                     '0:A5:2 2:C#6:2 4:E6:3 8:C#6:2 10:E6:2 12:A5:4'] }
      ],
      drums: {
        f1: { k: 'x..x..x...x..x..', s: '....x.......x...', g: '.......g..g....g', h: 'x.x.x.xxx.x.x.O.' },
        f2: { k: 'x..x..x.x.x..x..', s: '....x.......x...', g: '.......g..g..g.g', h: 'x.x.x.xxx.x.x.O.', x: 'g.x.g.x.g.x.g.x.' },
        f3: { k: 'x..x..x...x.x...', s: '....x.......x...', g: '..g....g..g..g.g', h: 'x.x.x.O.x.x.x.O.', x: 'g.x.g.x.g.x.g.x.' }
      },
      fills: { small: '....S.......S.ss', big: '....S..s.s..S.ss' },
      fillBars: { 3: 'small', 7: 'big', 11: 'small', 15: 'big', 19: 'small', 23: 'big' },
      crashBars: [0, 8, 16],
      keys: { drive: '0:2:0.8 3:1:0.6 6:2:0.7 8:2:0.7 11:1:0.6 14:2:0.75', drive2: '0:3:0.8 3:1:0.6 6:2:0.7 10:2:0.7 12:3:0.75' }
    }
  };

  /* ============================================================ pattern parsing */

  function pick(v, dict) {
    if (v == null) return null;
    if (typeof v === 'string' && dict && hasOwn.call(dict, v)) return dict[v];
    return v;
  }

  function parseBass(str, ch, nx, lo) {
    var out = [], toks = String(str).split(/\s+/), i;
    for (i = 0; i < toks.length; i++) {
      var tk = toks[i];
      if (!tk) continue;
      var m = /^(\d+)([A-Za-z]+)(\d+)([+-]?)$/.exec(tk);
      if (!m) throw new Error('bad bass token: ' + tk);
      out.push({ i: 'bass', s: +m[1], m: bassMidi(ch, nx, m[2], lo), d: +m[3], v: m[4] === '+' ? 1 : m[4] === '-' ? 0.7 : 0.9 });
    }
    return out;
  }

  function parseHits(str, type) {
    var out = [], toks = String(str).split(/\s+/), i;
    for (i = 0; i < toks.length; i++) {
      var tk = toks[i];
      if (!tk) continue;
      var p = tk.split(':');
      if (p.length < 2) throw new Error('bad hit token: ' + tk);
      out.push({ i: type, s: +p[0], d: +p[1], v: p.length > 2 && p[2] !== '' ? +p[2] : 0.8, x: p[3] || '' });
    }
    return out;
  }

  function parseNotes(str, type) {
    var out = [], toks = String(str).split(/\s+/), i;
    for (i = 0; i < toks.length; i++) {
      var tk = toks[i];
      if (!tk) continue;
      var p = tk.split(':');
      if (p.length < 3) throw new Error('bad note token: ' + tk);
      out.push({ i: type, s: +p[0], m: noteToMidi(p[1]), d: +p[2], v: p.length > 3 && p[3] !== '' ? +p[3] : 0.85 });
    }
    return out;
  }

  // one bar -> events pushed into loop[bar*16 + step]
  function composeBar(def, sec, j, bar, loop) {
    function add(ev) {
      var s = ev.s | 0;
      if (!(s >= 0 && s <= 15)) throw new Error('step out of range: ' + ev.s);
      loop[bar * 16 + s].push(ev);
    }
    var ch = parseChord(def.chords[bar]);
    var nx = parseChord(def.chords[(bar + 1) % def.chords.length]);
    var st, c, i, evs, e, pat;

    /* drums */
    var dr = def.drums[sec.drums];
    if (!dr) throw new Error('no drum pattern: ' + sec.drums);
    var fill = def.fillBars && def.fillBars[bar] ? def.fills[def.fillBars[bar]] : null;
    for (st = 0; st < 16; st++) {
      c = dr.k.charAt(st);
      if (c !== '.') add({ i: 'kick', s: st, v: VEL[c] });
      var sc = dr.s ? dr.s.charAt(st) : '.';
      var gc = dr.g ? dr.g.charAt(st) : '.';
      if (fill) {
        c = fill.charAt(st);
        if (c !== '.') {
          sc = '.'; gc = '.';
          if (c === 's') add({ i: 'snare', s: st, v: 0.8 });
          else if (c === 'S') add({ i: 'snare', s: st, v: 1 });
          else if (c === 'g') add({ i: 'snare', s: st, v: 0.3 });
          else if (c === '1' || c === '2' || c === '3') add({ i: 'tom', s: st, v: 0.9, p: c === '1' ? 175 : c === '2' ? 130 : 92 });
          else throw new Error('bad fill char: ' + c);
        }
      }
      if (sc !== '.') add({ i: 'snare', s: st, v: VEL[sc] });
      if (gc !== '.') add({ i: 'snare', s: st, v: VEL[gc] });
      if (dr.h) {
        c = dr.h.charAt(st);
        if (c === 'O') add({ i: 'ohat', s: st, v: 0.9 });
        else if (c !== '.') add({ i: 'hat', s: st, v: VEL[c] * (st % 4 === 0 ? 1 : st % 2 === 0 ? 0.78 : 0.62) });
      }
      if (dr.r) { c = dr.r.charAt(st); if (c !== '.') add({ i: 'rim', s: st, v: VEL[c] }); }
      if (dr.x) { c = dr.x.charAt(st); if (c !== '.') add({ i: 'shaker', s: st, v: VEL[c] }); }
    }
    if (def.crashBars && def.crashBars.indexOf(bar) >= 0) add({ i: 'crash', s: 0, v: 1 });

    /* bass */
    pat = sec.bass ? sec.bass[j] : null;
    if (pat) { evs = parseBass(pat, ch, nx, def.bassLo || 31); for (i = 0; i < evs.length; i++) add(evs[i]); }

    /* electric piano comping */
    pat = pick(sec.keys, def.keys);
    if (pat) {
      var kv = [pcAt(ch.root, 43)].concat(voiceChord(ch, 67));
      evs = parseHits(pat, 'ep');
      for (i = 0; i < evs.length; i++) { e = evs[i]; e.m = kv; add(e); }
    }

    /* brass stabs */
    pat = sec.brass ? sec.brass[j] : null;
    if (pat) {
      var bv = voiceChord(ch, def.brassLow ? 55 : 72);
      bv.unshift(pcAt(ch.root, def.brassLow ? 36 : 45));
      evs = parseHits(pat, 'brass');
      for (i = 0; i < evs.length; i++) { e = evs[i]; e.m = bv; e.sw = e.x === 'swell'; add(e); }
    }

    /* brass melody (harmonised in three voices) */
    pat = sec.brassMel ? sec.brassMel[j] : null;
    if (pat) {
      evs = parseNotes(pat, 'brass');
      for (i = 0; i < evs.length; i++) { e = evs[i]; e.m = harmonize(e.m, ch, 3); e.sw = false; add(e); }
    }

    /* lead */
    pat = sec.lead ? sec.lead[j] : null;
    if (pat) {
      evs = parseNotes(pat, def.leadType === 'synth' ? 'lead' : 'vibe');
      for (i = 0; i < evs.length; i++) { e = evs[i]; e.m += (sec.leadOct || 0) * 12; add(e); }
    }

    /* pad */
    if (sec.pad) add({ i: 'pad', s: 0, d: 16, v: sec.pad, m: [pcAt(ch.root, 48)].concat(voiceChord(ch, 62)) });
  }

  function buildLoop(def) {
    var total = 0, i, j, bar = 0, loop = [];
    for (i = 0; i < def.sections.length; i++) total += def.sections[i].bars;
    for (i = 0; i < total * 16; i++) loop.push([]);
    for (i = 0; i < def.sections.length; i++) {
      for (j = 0; j < def.sections[i].bars; j++, bar++) composeBar(def, def.sections[i], j, bar, loop);
    }
    def.bars = total;
    return loop;
  }

  /* ================================================================== mixing */

  var MIX = {
    music: 0.68,          // music bus -> master
    sfx: 1.0,            // sfx bus -> master
    reverb: 0.6,         // reverb return
    limitThreshold: -1.5, limitRatio: 20, limitPost: 0.906,   // limiter (compressor) + compensation for its makeup gain
    bus: { drums: 1.0, hat: 1.0, shaker: 1.0, bass: 0.12, keys: 0.14, brass: 0.17, vibe: 0.24, lead: 0.22, pad: 0.06 },
    lv: { kick: 0.62, snare: 0.5, hat: 0.2, ohat: 0.17, rim: 0.34, shaker: 0.16, tom: 0.55, crash: 0.15 }
  };

  var LOOKAHEAD = 0.12;   // seconds scheduled ahead of AudioContext.currentTime
  var TICK_MS = 25;

  /* ============================================================ graph + buffers */

  function makeNoise(ctx) {
    var sr = ctx.sampleRate, n = Math.floor(sr * 2), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    var s = 0x9E3779B9 | 0;
    for (var i = 0; i < n; i++) {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      d[i] = ((s >>> 0) / 4294967296) * 2 - 1;
    }
    return buf;
  }

  // short stereo impulse response: decaying, progressively darker noise with a 12 ms pre-delay
  function makeImpulse(ctx) {
    var sr = ctx.sampleRate, dur = 1.25, n = Math.floor(sr * dur), buf = ctx.createBuffer(2, n, sr);
    var pre = Math.floor(sr * 0.012);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c), lp = 0, e = 0, i, s = (0x51ED270B + c * 7919) | 0;
      for (i = 0; i < n; i++) {
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
        var x = ((s >>> 0) / 4294967296) * 2 - 1;
        var tt = i / n, a = 0.18 + 0.7 * tt;
        lp = lp * a + x * (1 - a);
        d[i] = i < pre ? 0 : lp * Math.pow(1 - tt, 1.5) * Math.exp(-3.2 * tt);
        e += d[i] * d[i];
      }
      var k = 1 / Math.sqrt(e);           // unit energy per channel
      for (i = 0; i < n; i++) d[i] *= k;
    }
    return buf;
  }

  function buildGraph(ctx, live) {
    var g = { ctx: ctx, live: !!live };
    g.master = ctx.createGain();
    g.limiter = ctx.createDynamicsCompressor();
    g.limiter.threshold.value = MIX.limitThreshold;
    g.limiter.knee.value = 0;
    g.limiter.ratio.value = MIX.limitRatio;
    g.limiter.attack.value = 0.002;
    g.limiter.release.value = 0.12;
    g.post = ctx.createGain();
    g.post.gain.value = MIX.limitPost;
    g.mute = ctx.createGain();
    g.master.connect(g.limiter); g.limiter.connect(g.post); g.post.connect(g.mute); g.mute.connect(ctx.destination);

    g.musicBus = ctx.createGain();
    g.duck = ctx.createGain();
    g.musicVol = ctx.createGain();
    g.musicVol.gain.value = MIX.music;
    g.musicBus.connect(g.duck); g.duck.connect(g.musicVol); g.musicVol.connect(g.master);

    g.sfxBus = ctx.createGain();
    g.sfxVol = ctx.createGain();
    g.sfxVol.gain.value = MIX.sfx;
    g.sfxBus.connect(g.sfxVol); g.sfxVol.connect(g.master);

    g.revIn = ctx.createGain();
    var hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 240;
    lp.type = 'lowpass'; lp.frequency.value = 5200;
    g.conv = ctx.createConvolver();
    g.conv.normalize = false;
    g.conv.buffer = makeImpulse(ctx);
    g.revOut = ctx.createGain();
    g.revOut.gain.value = MIX.reverb;
    g.revIn.connect(hp); hp.connect(lp); lp.connect(g.conv); g.conv.connect(g.revOut); g.revOut.connect(g.master);

    g.noise = makeNoise(ctx);

    var re = new Float32Array(24), im = new Float32Array(24);
    for (var k = 1; k < 24; k++) im[k] = (0.6 / k) + (k % 2 ? 0.4 / k : 0);   // saw + square blend
    g.bassWave = ctx.createPeriodicWave(re, im);
    return g;
  }

  /* ================================================================ session */

  function makeSession(g, def, name) {
    var ctx = g.ctx;
    var s = { g: g, ctx: ctx, def: def, name: name, solo: null, nextStep: 0, nextTime: 0, oscs: [] };
    s.stepDur = 60 / def.bpm / 4;
    s.swingDelay = (2 * def.swing - 1) * s.stepDur;
    s.out = ctx.createGain();
    s.wet = ctx.createGain();
    s.out.connect(g.musicBus);
    s.wet.connect(g.revIn);
    // per-track level trim (def.gain, default 1) so every track sits at a similar loudness
    var trim = ctx.createGain(), trimWet = ctx.createGain();
    trim.gain.value = def.gain || 1; trimWet.gain.value = def.gain || 1;
    s.out.disconnect(); s.wet.disconnect();
    s.out.connect(trim); trim.connect(g.musicBus);
    s.wet.connect(trimWet); trimWet.connect(g.revIn);
    s.trim = trim; s.trimWet = trimWet;
    if (!def._loop) def._loop = buildLoop(def);

    function bus(level, send, pan) {
      var n = ctx.createGain(), last = n;
      n.gain.value = level;
      if (pan && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner();
        p.pan.value = pan;
        n.connect(p); last = p;
      }
      last.connect(s.out);
      if (send) { var sg = ctx.createGain(); sg.gain.value = send; last.connect(sg); sg.connect(s.wet); }
      return n;
    }
    function lfo(rate) { var o = ctx.createOscillator(); o.frequency.value = rate; o.start(0); s.oscs.push(o); return o; }

    s.bus = {};
    s.bus.drums = bus(MIX.bus.drums, 0.05, 0);
    s.bus.hat = bus(MIX.bus.hat, 0, 0.22);
    s.bus.shaker = bus(MIX.bus.shaker, 0, -0.3);
    s.bus.bass = bus(MIX.bus.bass, 0, 0);
    s.bus.brass = bus(MIX.bus.brass, 0.22, -0.12);
    s.bus.pad = bus(MIX.bus.pad, 0.6, 0);

    // shared drum filters
    s.hatHP = ctx.createBiquadFilter();
    s.hatHP.type = 'highpass'; s.hatHP.frequency.value = 7200; s.hatHP.Q.value = 0.8;
    s.hatHP.connect(s.bus.hat);
    s.shkBP = ctx.createBiquadFilter();
    s.shkBP.type = 'bandpass'; s.shkBP.frequency.value = 6400; s.shkBP.Q.value = 1.1;
    s.shkBP.connect(s.bus.shaker);
    s.snrBP = ctx.createBiquadFilter();
    s.snrBP.type = 'bandpass'; s.snrBP.frequency.value = 2300; s.snrBP.Q.value = 0.6;
    var snrHP = ctx.createBiquadFilter();
    snrHP.type = 'highpass'; snrHP.frequency.value = 800;
    s.snrBP.connect(snrHP); snrHP.connect(s.bus.drums);

    // electric piano: centre + antiphase side components (stereo tremolo)
    var keys = ctx.createGain();
    keys.gain.value = MIX.bus.keys;
    var kl = lfo(4.7), kd = ctx.createGain(), kinv = ctx.createGain();
    kd.gain.value = MIX.bus.keys * 0.22; kinv.gain.value = -1;
    kl.connect(kd); kd.connect(keys.gain); kd.connect(kinv);
    var ksend = ctx.createGain(); ksend.gain.value = 0.25; keys.connect(ksend); ksend.connect(s.wet);
    if (ctx.createStereoPanner) {
      var kc = ctx.createGain(), sl = ctx.createGain(), sr = ctx.createGain();
      var pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner();
      kc.gain.value = 0.7; sl.gain.value = 0.25; sr.gain.value = 0.25; pl.pan.value = -1; pr.pan.value = 1;
      kd.connect(sl.gain); kinv.connect(sr.gain);
      keys.connect(kc); kc.connect(s.out);
      keys.connect(sl); sl.connect(pl); pl.connect(s.out);
      keys.connect(sr); sr.connect(pr); pr.connect(s.out);
    } else {
      keys.connect(s.out);
    }
    s.bus.keys = keys;

    // vibraphone: motor tremolo
    var vb = ctx.createGain();
    vb.gain.value = MIX.bus.vibe;
    var vl = lfo(5.4), vd = ctx.createGain();
    vd.gain.value = MIX.bus.vibe * 0.2;
    vl.connect(vd); vd.connect(vb.gain);
    vb.connect(s.out);
    var vs = ctx.createGain(); vs.gain.value = 0.3; vb.connect(vs); vs.connect(s.wet);
    s.bus.vibe = vb;

    // synth lead: tempo-synced (dotted 8th) feedback delay
    var lead = ctx.createGain();
    lead.gain.value = MIX.bus.lead;
    lead.connect(s.out);
    var ls = ctx.createGain(); ls.gain.value = 0.25; lead.connect(ls); ls.connect(s.wet);
    var dl = ctx.createDelay(1.0), df = ctx.createGain(), dlp = ctx.createBiquadFilter();
    var dout = ctx.createGain(), dwet = ctx.createGain();
    dl.delayTime.value = Math.min(0.95, s.stepDur * 3);
    df.gain.value = 0.3; dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    dout.gain.value = 0.3; dwet.gain.value = 0.3;
    lead.connect(dl); dl.connect(dlp); dlp.connect(df); df.connect(dl);
    dlp.connect(dout); dout.connect(s.out);
    dlp.connect(dwet); dwet.connect(s.wet);
    s.bus.lead = lead;
    var vibOsc = lfo(5.6), vibG = ctx.createGain();
    vibG.gain.value = 11;                           // +-11 cents
    vibOsc.connect(vibG);
    s.vib = vibG;
    return s;
  }

  function disposeSession(s) {
    try { s.out.disconnect(); s.wet.disconnect(); } catch (e) { /* ignore */ }
    try { if (s.trim) { s.trim.disconnect(); s.trimWet.disconnect(); } } catch (e) { /* ignore */ }
    for (var i = 0; i < s.oscs.length; i++) { try { s.oscs[i].stop(); } catch (e) { /* ignore */ } }
  }

  /* ============================================================== instruments */

  function nsrc(s, t, dur) {
    var n = s.ctx.createBufferSource();
    n.buffer = s.g.noise; n.loop = true;
    n.start(t, rnd() * 1.6); n.stop(t + dur);
    return n;
  }

  function kick(s, t, v) {
    var ctx = s.ctx, o = ctx.createOscillator(), a = ctx.createGain();
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.085);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.002);
    a.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(a); a.connect(s.bus.drums);
    o.start(t); o.stop(t + 0.32);
    var c = ctx.createOscillator(), ca = ctx.createGain();          // beater click
    c.type = 'triangle';
    c.frequency.setValueAtTime(1200, t);
    c.frequency.exponentialRampToValueAtTime(260, t + 0.02);
    ca.gain.setValueAtTime(v * 0.3, t);
    ca.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    c.connect(ca); ca.connect(s.bus.drums);
    c.start(t); c.stop(t + 0.035);
  }

  function snare(s, t, v, ghost) {
    var ctx = s.ctx, dur = ghost ? 0.07 : 0.17;
    var n = nsrc(s, t, dur + 0.02), a = ctx.createGain();
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v * 1.6, t + 0.001);
    a.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(a); a.connect(s.snrBP);
    if (!ghost) {
      var o = ctx.createOscillator(), oa = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(235, t);
      o.frequency.exponentialRampToValueAtTime(170, t + 0.06);
      oa.gain.setValueAtTime(v * 0.5, t);
      oa.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      o.connect(oa); oa.connect(s.bus.drums);
      o.start(t); o.stop(t + 0.12);
    }
  }

  function hat(s, t, v, open) {
    var ctx = s.ctx, dur = open ? 0.24 : 0.045;
    var n = nsrc(s, t, dur + 0.02), a = ctx.createGain();
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.001);
    a.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(a); a.connect(s.hatHP);
  }

  function rim(s, t, v) {
    var ctx = s.ctx, o = ctx.createOscillator(), a = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = 1750;
    a.gain.setValueAtTime(v, t);
    a.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
    o.connect(a); a.connect(s.bus.drums);
    o.start(t); o.stop(t + 0.03);
    var o2 = ctx.createOscillator(), a2 = ctx.createGain();
    o2.frequency.value = 460;
    a2.gain.setValueAtTime(v * 0.6, t);
    a2.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o2.connect(a2); a2.connect(s.bus.drums);
    o2.start(t); o2.stop(t + 0.05);
    var n = nsrc(s, t, 0.015), na = ctx.createGain();
    na.gain.setValueAtTime(v * 0.8, t);
    na.gain.exponentialRampToValueAtTime(0.001, t + 0.008);
    n.connect(na); na.connect(s.snrBP);
  }

  function shaker(s, t, v) {
    var ctx = s.ctx, n = nsrc(s, t, 0.08), a = ctx.createGain();
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.012);
    a.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    n.connect(a); a.connect(s.shkBP);
  }

  function tom(s, t, v, pitch) {
    var ctx = s.ctx, o = ctx.createOscillator(), a = ctx.createGain();
    o.frequency.setValueAtTime(pitch * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(pitch, t + 0.06);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.002);
    a.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(a); a.connect(s.bus.drums);
    o.start(t); o.stop(t + 0.28);
  }

  function crash(s, t, v) {
    var ctx = s.ctx, n = nsrc(s, t, 1.35), hp = ctx.createBiquadFilter(), a = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = 4200; hp.Q.value = 0.7;
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.002);
    a.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    n.connect(hp); hp.connect(a); a.connect(s.bus.hat);
  }

  function bass(s, t, m, dur, v) {
    var ctx = s.ctx, f = mtof(m), end = t + dur, stopAt = end + 0.2;
    var o = ctx.createOscillator(), sub = ctx.createOscillator(), lp = ctx.createBiquadFilter(), a = ctx.createGain(), sg = ctx.createGain();
    o.setPeriodicWave(s.g.bassWave); o.frequency.value = f;
    sub.frequency.value = f;
    lp.type = 'lowpass'; lp.Q.value = 4;
    lp.frequency.setValueAtTime(f * 10 + 300, t);
    lp.frequency.exponentialRampToValueAtTime(f * 2.2 + 160, t + 0.13);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.005);
    a.gain.setTargetAtTime(v * 0.7, t + 0.005, 0.12);
    a.gain.setTargetAtTime(0, end, 0.025);
    sg.gain.value = 0.7;
    o.connect(lp); lp.connect(a); sub.connect(sg); sg.connect(a); a.connect(s.bus.bass);
    o.start(t); sub.start(t); o.stop(stopAt); sub.stop(stopAt);
  }

  // Rhodes-like electric piano: 2-operator FM (1:1 body + high-ratio tine) with a percussive index envelope
  function ep(s, t, m, dur, v) {
    var ctx = s.ctx, f = mtof(m), end = t + dur, stopAt = end + 0.25;
    var car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
    var tine = ctx.createOscillator(), tg = ctx.createGain(), a = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f;
    mg.gain.setValueAtTime(f * (0.8 + 2.2 * v), t);
    mg.gain.exponentialRampToValueAtTime(f * 0.22, t + 0.5);
    mod.connect(mg); mg.connect(car.frequency);
    tine.frequency.value = f * (m >= 76 ? 7 : 14);
    tg.gain.setValueAtTime(f * 0.8 * v, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    tine.connect(tg); tg.connect(car.frequency);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.004);
    a.gain.setTargetAtTime(v * 0.3, t + 0.004, 0.42);
    a.gain.setTargetAtTime(0, end, 0.035);
    car.connect(a); a.connect(s.bus.keys);
    car.start(t); mod.start(t); tine.start(t);
    car.stop(stopAt); mod.stop(stopAt); tine.stop(stopAt);
  }

  // brass section: detuned saw pairs through one low-pass with a fast "blat" envelope
  function brass(s, t, notes, dur, v, swell) {
    var ctx = s.ctx, end = t + dur, lp = ctx.createBiquadFilter(), a = ctx.createGain(), i, j;
    var peakF = 1400 + 2600 * v, stopAt;
    lp.type = 'lowpass'; lp.Q.value = 1.4;
    if (swell) {
      stopAt = end + 0.1;
      lp.frequency.setValueAtTime(260, t);
      lp.frequency.exponentialRampToValueAtTime(peakF, end);
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(v * 0.12, t + 0.05);
      a.gain.linearRampToValueAtTime(v, end - 0.03);
      a.gain.linearRampToValueAtTime(0, end + 0.05);
    } else {
      stopAt = end + 0.25;
      lp.frequency.setValueAtTime(350, t);
      lp.frequency.exponentialRampToValueAtTime(peakF, t + 0.03);
      lp.frequency.exponentialRampToValueAtTime(peakF * 0.55, t + 0.14);
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(v, t + 0.012);
      a.gain.setTargetAtTime(v * 0.8, t + 0.012, 0.08);
      a.gain.setTargetAtTime(0, end, 0.03);
    }
    for (i = 0; i < notes.length; i++) {
      for (j = 0; j < 2; j++) {
        var o = ctx.createOscillator(), det = j ? 7 : -7;
        o.type = 'sawtooth';
        o.frequency.value = mtof(notes[i]);
        o.detune.setValueAtTime(det - 40, t);                 // slight scoop into the note
        o.detune.linearRampToValueAtTime(det, t + 0.035);
        o.connect(lp); o.start(t); o.stop(stopAt);
      }
    }
    lp.connect(a); a.connect(s.bus.brass);
  }

  // vibraphone-like lead: sine + 4th and 10th partials, long decay
  function vibe(s, t, m, dur, v) {
    var ctx = s.ctx, f = mtof(m), rel = t + dur + 0.3, stopAt = rel + 0.3;
    var o = ctx.createOscillator(), a = ctx.createGain();
    o.frequency.value = f;
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.003);
    a.gain.setTargetAtTime(0, t + 0.003, 0.55);
    a.gain.setTargetAtTime(0, rel, 0.05);
    o.connect(a); a.connect(s.bus.vibe);
    o.start(t); o.stop(stopAt);
    var o2 = ctx.createOscillator(), a2 = ctx.createGain();
    o2.frequency.value = f * 4;
    a2.gain.setValueAtTime(v * 0.3, t);
    a2.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o2.connect(a2); a2.connect(s.bus.vibe);
    o2.start(t); o2.stop(t + 0.27);
    var o3 = ctx.createOscillator(), a3 = ctx.createGain();
    o3.frequency.value = f * 10;
    a3.gain.setValueAtTime(v * 0.1, t);
    a3.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o3.connect(a3); a3.connect(s.bus.vibe);
    o3.start(t); o3.stop(t + 0.07);
  }

  // filtered synth lead: saw + square, light vibrato
  function synth(s, t, m, dur, v) {
    var ctx = s.ctx, f = mtof(m), end = t + dur, stopAt = end + 0.2;
    var o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain();
    var lp = ctx.createBiquadFilter(), a = ctx.createGain();
    o1.type = 'sawtooth'; o1.frequency.value = f;
    o2.type = 'square'; o2.frequency.value = f; o2.detune.value = 8;
    s.vib.connect(o1.detune); s.vib.connect(o2.detune);
    g2.gain.value = 0.45;
    lp.type = 'lowpass'; lp.Q.value = 2.5;
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.exponentialRampToValueAtTime(1200 + 2600 * v, t + 0.025);
    lp.frequency.exponentialRampToValueAtTime(900 + 900 * v, t + 0.18);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.008);
    a.gain.setTargetAtTime(v * 0.75, t + 0.008, 0.1);
    a.gain.setTargetAtTime(0, end, 0.03);
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(a); a.connect(s.bus.lead);
    o1.start(t); o2.start(t); o1.stop(stopAt); o2.stop(stopAt);
  }

  function pad(s, t, notes, dur, v) {
    var ctx = s.ctx, end = t + dur, stopAt = end + 0.7;
    var lp = ctx.createBiquadFilter(), a = ctx.createGain(), i, j;
    lp.type = 'lowpass'; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(1300, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(700, end + 0.5);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.5);
    a.gain.setValueAtTime(v, end);
    a.gain.linearRampToValueAtTime(0, end + 0.6);
    for (i = 0; i < notes.length; i++) {
      for (j = 0; j < 2; j++) {
        var o = ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = mtof(notes[i]); o.detune.value = j ? 8 : -8;
        o.connect(lp); o.start(t); o.stop(stopAt);
      }
    }
    lp.connect(a); a.connect(s.bus.pad);
  }

  var GROUP = { kick: 'drums', snare: 'drums', hat: 'drums', ohat: 'drums', rim: 'drums', shaker: 'drums',
                tom: 'drums', crash: 'drums', bass: 'bass', ep: 'keys', brass: 'brass', vibe: 'vibe',
                lead: 'lead', pad: 'pad' };

  // schedule every event of one 16th-note step (the single code path used live AND offline)
  function scheduleStep(s, gstep, nominal) {
    var loop = s.def._loop, L = loop.length;
    var evs = loop[((gstep % L) + L) % L];
    var t = nominal + ((gstep & 1) ? s.swingDelay : 0);
    var sd = s.stepDur, lv = MIX.lv, i, j, e, d;
    for (i = 0; i < evs.length; i++) {
      e = evs[i];
      if (s.solo && GROUP[e.i] !== s.solo) continue;
      d = e.d ? e.d * sd : 0;
      switch (e.i) {
        case 'kick': kick(s, t, e.v * lv.kick); break;
        case 'snare': snare(s, t, e.v * lv.snare, e.v < 0.45); break;
        case 'hat': hat(s, t, e.v * lv.hat, false); break;
        case 'ohat': hat(s, t, e.v * lv.ohat, true); break;
        case 'rim': rim(s, t, e.v * lv.rim); break;
        case 'shaker': shaker(s, t, e.v * lv.shaker); break;
        case 'tom': tom(s, t, e.v * lv.tom, e.p); break;
        case 'crash': crash(s, t, e.v * lv.crash); break;
        case 'bass': bass(s, t, e.m, d, e.v); break;
        case 'ep':
          for (j = 0; j < e.m.length; j++) ep(s, t, e.m[j], d, e.v * (j === 0 ? 0.7 : 1));
          break;
        case 'brass': brass(s, t, e.m, d, e.v, e.sw); break;
        case 'vibe': vibe(s, t, e.m, d, e.v); break;
        case 'lead': synth(s, t, e.m, d, e.v); break;
        case 'pad': pad(s, t, e.m, d, e.v); break;
      }
    }
  }

  /* ================================================================ live engine */

  var ctx = null, graph = null, session = null, timer = null;
  var wantTrack = null, wantFade = 0.6;
  var cfg = { music: 1, sfx: 1, muted: false };
  var stats = { steps: 0, starts: 0, resyncs: 0, errors: 0, lastError: '' };

  function noteError(e) {
    stats.errors++;
    stats.lastError = String(e && e.message ? e.message : e);
  }
  function noop() {}
  function ready() { return !!ctx && !!graph && ctx.state === 'running'; }

  // Pin a param at its present value at time t, so the ramp that follows starts at t.
  // cancelAndHoldAtTime() alone is not enough: when the last automation already ended before t it inserts no
  // hold event, and the next linearRamp would then run from that old event's time (a track stopped 30 s after
  // it started would be cut off at once instead of fading out).
  function hold(p, t) {
    var v;
    if (p.cancelAndHoldAtTime) {
      try { p.cancelAndHoldAtTime(t); } catch (e) { /* fall through */ }
    }
    v = p.value;
    p.cancelScheduledValues(t);
    p.setValueAtTime(v, t);
  }

  function fadeOut(s, fade) {
    var now = ctx.currentTime;
    hold(s.out.gain, now); hold(s.wet.gain, now);
    if (fade <= 0) {
      s.out.gain.setValueAtTime(0, now); s.wet.gain.setValueAtTime(0, now);
    } else {
      s.out.gain.linearRampToValueAtTime(0, now + fade);
      s.wet.gain.linearRampToValueAtTime(0, now + fade);
    }
    setTimeout(function () { disposeSession(s); }, (fade + 0.4) * 1000);
  }

  function startPending() {
    var name = wantTrack;
    wantTrack = null;
    var fade = wantFade;
    if (session) fadeOut(session, fade);
    session = makeSession(graph, TRACKS[name], name);
    var now = ctx.currentTime;
    session.nextStep = 0;
    session.nextTime = now + 0.08;
    if (fade > 0) {
      session.out.gain.setValueAtTime(0, now);
      session.out.gain.linearRampToValueAtTime(1, now + fade);
      session.wet.gain.setValueAtTime(0, now);
      session.wet.gain.linearRampToValueAtTime(1, now + fade);
    }
    stats.starts++;
  }

  // lookahead scheduler, driven only by AudioContext.currentTime
  function tick() {
    try {
      if (!ctx || !graph || ctx.state !== 'running') return;      // suspended: schedule nothing
      if (wantTrack) startPending();
      var s = session;
      if (!s) return;
      var now = ctx.currentTime;
      if (s.nextTime < now - 0.005) {
        // fell behind (throttled timer, clock jump): skip ahead to the next bar boundary, never burst a backlog
        var skip = Math.ceil((now + 0.03 - s.nextTime) / s.stepDur);
        var target = s.nextStep + skip, rem = target % 16;
        if (rem) target += 16 - rem;
        s.nextTime += (target - s.nextStep) * s.stepDur;
        s.nextStep = target;
        stats.resyncs++;
      }
      var guard = 0;
      while (s.nextTime < now + LOOKAHEAD && guard++ < 32) {
        scheduleStep(s, s.nextStep, s.nextTime);
        s.nextStep++;
        s.nextTime += s.stepDur;
        stats.steps++;
      }
    } catch (e) { noteError(e); }
  }

  function onVisibility() {
    try {
      if (!ctx || !graph) return;
      if (global.document.hidden) {
        if (ctx.state === 'running' && ctx.suspend) { var p = ctx.suspend(); if (p && p.catch) p.catch(noop); }
      } else if (ctx.state !== 'running' && ctx.state !== 'closed' && ctx.resume) {
        var q = ctx.resume(); if (q && q.catch) q.catch(noop);
      }
    } catch (e) { noteError(e); }
  }

  /* =================================================================== sfx */

  // oscillator blip: pitch glide(s) + attack/decay envelope
  function blip(g, t, o) {
    var ctx = g.ctx, osc = ctx.createOscillator(), a = ctx.createGain();
    var at = o.a == null ? 0.002 : o.a, end = t + at + o.d;
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + (o.glide || o.d));
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.g2 || (at + o.d)));
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(o.v, t + at);
    a.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(a); a.connect(o.dest);
    osc.start(t); osc.stop(end + 0.02);
  }

  // filtered noise burst: filter sweep(s) + attack/decay envelope
  function burst(g, t, o) {
    var ctx = g.ctx, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
    var at = o.a == null ? 0.001 : o.a, end = t + at + o.d;
    n.buffer = g.noise; n.loop = true;
    f.type = o.ft || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f0, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + (o.g1 || o.d));
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + (o.g2 || (at + o.d)));
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(o.v, t + at);
    a.gain.exponentialRampToValueAtTime(0.0001, end);
    n.connect(f); f.connect(a); a.connect(o.dest);
    n.start(t, rnd() * 1.6); n.stop(end + 0.02);
  }

  // dur = nominal length (s), gain = calibrated level, rev = reverb send, sweep = stereo pan sweep width
  var SFX = {
    whoosh: { dur: 0.34, gain: 1, rev: 0.04, sweep: 0.6, fn: function (g, t, o) {
      burst(g, t, { ft: 'bandpass', f0: 380, f1: 3400, g1: 0.13, f2: 900, g2: 0.3, q: 1.3, a: 0.09, d: 0.21, v: 1, dest: o });
      burst(g, t + 0.02, { ft: 'highpass', f0: 5200, q: 0.7, a: 0.08, d: 0.13, v: 0.28, dest: o });
    } },
    whooshBig: { dur: 0.62, gain: 0.767, rev: 0.08, sweep: 0.8, fn: function (g, t, o) {
      burst(g, t, { ft: 'bandpass', f0: 180, f1: 2600, g1: 0.27, f2: 380, g2: 0.55, q: 1.0, a: 0.24, d: 0.3, v: 1, dest: o });
      burst(g, t, { ft: 'lowpass', f0: 300, f1: 700, g1: 0.26, f2: 200, g2: 0.5, q: 0.7, a: 0.22, d: 0.28, v: 0.7, dest: o });
      burst(g, t + 0.05, { ft: 'highpass', f0: 4500, q: 0.7, a: 0.2, d: 0.2, v: 0.22, dest: o });
      blip(g, t, { f0: 60, f1: 115, glide: 0.27, f2: 52, g2: 0.55, a: 0.24, d: 0.3, v: 0.6, dest: o });
    } },
    hit: { dur: 0.32, gain: 0.529, rev: 0.06, fn: function (g, t, o) {
      blip(g, t, { f0: 190, f1: 52, glide: 0.11, a: 0.002, d: 0.27, v: 1, dest: o });
      burst(g, t, { ft: 'lowpass', f0: 2200, f1: 500, glide: 0.05, q: 0.7, a: 0.001, d: 0.07, v: 0.8, dest: o });
      blip(g, t, { type: 'triangle', f0: 1400, f1: 480, glide: 0.02, a: 0.001, d: 0.025, v: 0.4, dest: o });
    } },
    slam: { dur: 0.95, gain: 0.468, rev: 0.22, fn: function (g, t, o) {
      blip(g, t, { f0: 96, f1: 34, glide: 0.4, a: 0.003, d: 0.85, v: 1, dest: o });
      blip(g, t, { type: 'triangle', f0: 150, f1: 58, glide: 0.2, a: 0.002, d: 0.3, v: 0.55, dest: o });
      burst(g, t, { ft: 'lowpass', f0: 1400, f1: 300, glide: 0.1, q: 0.8, a: 0.001, d: 0.17, v: 0.9, dest: o });
      burst(g, t, { ft: 'bandpass', f0: 2400, q: 1.0, a: 0.001, d: 0.045, v: 0.6, dest: o });
    } },
    pop: { dur: 0.12, gain: 0.58, rev: 0.03, fn: function (g, t, o) {
      blip(g, t, { f0: 280, f1: 950, glide: 0.045, a: 0.001, d: 0.09, v: 1, dest: o });
      blip(g, t, { type: 'triangle', f0: 560, f1: 1900, glide: 0.045, a: 0.001, d: 0.05, v: 0.25, dest: o });
      burst(g, t, { ft: 'highpass', f0: 3000, q: 0.7, a: 0.0005, d: 0.006, v: 0.3, dest: o });
    } },
    tick: { dur: 0.05, gain: 0.432, rev: 0, fn: function (g, t, o) {
      blip(g, t, { f0: 2400, a: 0.0005, d: 0.03, v: 1, dest: o });
      burst(g, t, { ft: 'bandpass', f0: 5200, q: 2, a: 0.0005, d: 0.012, v: 0.6, dest: o });
    } },
    type: { dur: 0.06, gain: 0.7, rev: 0, fn: function (g, t, o) {
      burst(g, t, { ft: 'bandpass', f0: 1900, q: 1.5, a: 0.001, d: 0.03, v: 1, dest: o });
      blip(g, t, { f0: 240, f1: 180, glide: 0.03, a: 0.001, d: 0.035, v: 0.5, dest: o });
    } },
    ring: { dur: 1.3, gain: 0.43, rev: 0.1, fn: function (g, t, o) {
      var ctx = g.ctx, a = ctx.createGain(), lfo = ctx.createOscillator(), sm = ctx.createBiquadFilter(), lg = ctx.createGain();
      var parts = [[1318, 0.5], [2637, 0.16], [3951, 0.06], [1661, 0.42], [3322, 0.13], [4983, 0.05]], i;
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(0.62, t + 0.008);
      a.gain.setValueAtTime(0.62, t + 1.1);
      a.gain.linearRampToValueAtTime(0, t + 1.22);
      lfo.type = 'square'; lfo.frequency.value = 22;       // clapper
      sm.type = 'lowpass'; sm.frequency.value = 150;
      lg.gain.value = 0.38;
      lfo.connect(sm); sm.connect(lg); lg.connect(a.gain);
      for (i = 0; i < parts.length; i++) {
        var os = ctx.createOscillator(), og = ctx.createGain();
        os.frequency.value = parts[i][0]; og.gain.value = parts[i][1];
        os.connect(og); og.connect(a); os.start(t); os.stop(t + 1.25);
      }
      a.connect(o);
      lfo.start(t); lfo.stop(t + 1.25);
    } },
    hangup: { dur: 0.3, gain: 0.6, rev: 0.02, fn: function (g, t, o) {
      var ctx = g.ctx, a = ctx.createGain(), bp = ctx.createBiquadFilter();
      var sq = ctx.createOscillator(), sg = ctx.createGain(), sn = ctx.createOscillator(), ng = ctx.createGain();
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(1, t + 0.005);
      a.gain.setValueAtTime(1, t + 0.2);
      a.gain.linearRampToValueAtTime(0, t + 0.27);
      bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.7;
      sq.type = 'square'; sq.frequency.value = 480; sg.gain.value = 0.5;
      sn.frequency.value = 480; ng.gain.value = 0.6;
      sq.connect(sg); sg.connect(bp); sn.connect(ng); ng.connect(bp); bp.connect(a); a.connect(o);
      sq.start(t); sn.start(t); sq.stop(t + 0.29); sn.stop(t + 0.29);
    } },
    water: { dur: 1.65, gain: 0.836, rev: 0.05, fn: function (g, t, o) {
      var ctx = g.ctx, n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), a = ctx.createGain();
      var l1 = ctx.createOscillator(), l2 = ctx.createOscillator(), g1 = ctx.createGain(), g2 = ctx.createGain(), i;
      n.buffer = g.noise; n.loop = true;
      bp.type = 'bandpass'; bp.Q.value = 1.1;
      bp.frequency.setValueAtTime(650, t);
      bp.frequency.exponentialRampToValueAtTime(2100, t + 1.5);       // the glass fills up
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(0.75, t + 0.08);
      a.gain.setValueAtTime(0.75, t + 1.35);
      a.gain.linearRampToValueAtTime(0, t + 1.55);
      l1.frequency.value = 13; l2.frequency.value = 19.5; g1.gain.value = 0.22; g2.gain.value = 0.16;
      l1.connect(g1); g1.connect(a.gain); l2.connect(g2); g2.connect(a.gain);       // bubbling
      n.connect(bp); bp.connect(a); a.connect(o);
      n.start(t, rnd() * 1.6); n.stop(t + 1.6); l1.start(t); l2.start(t); l1.stop(t + 1.6); l2.stop(t + 1.6);
      for (i = 0; i < 16; i++) {
        var f = 500 + rnd() * 900;
        blip(g, t + 0.05 + rnd() * 1.4, { f0: f, f1: f * 1.7, glide: 0.04, a: 0.004, d: 0.045, v: 0.18 + rnd() * 0.22, dest: o });
      }
    } },
    bite: { dur: 0.22, gain: 0.754, rev: 0.03, fn: function (g, t, o) {
      var dt = [0, 0.034, 0.071], i;
      for (i = 0; i < 3; i++) burst(g, t + dt[i], { ft: 'bandpass', f0: 2400 + rnd() * 800, q: 1.2, a: 0.001, d: 0.024, v: 0.7 + rnd() * 0.3, dest: o });
      burst(g, t, { ft: 'lowpass', f0: 900, f1: 350, glide: 0.1, q: 0.8, a: 0.002, d: 0.13, v: 0.7, dest: o });
      burst(g, t + 0.105, { ft: 'highpass', f0: 3600, q: 0.8, a: 0.001, d: 0.035, v: 0.8, dest: o });
      blip(g, t + 0.105, { f0: 320, f1: 140, glide: 0.04, a: 0.001, d: 0.05, v: 0.4, dest: o });
    } },
    splash: { dur: 0.8, gain: 0.379, rev: 0.12, fn: function (g, t, o) {
      var i;
      burst(g, t, { ft: 'bandpass', f0: 3200, f1: 700, glide: 0.45, q: 0.8, a: 0.006, d: 0.55, v: 1, dest: o });
      burst(g, t, { ft: 'highpass', f0: 5000, q: 0.7, a: 0.004, d: 0.3, v: 0.5, dest: o });
      blip(g, t, { f0: 210, f1: 65, glide: 0.14, a: 0.003, d: 0.2, v: 0.8, dest: o });
      for (i = 0; i < 6; i++) {
        var f = 900 + rnd() * 1300;
        blip(g, t + 0.16 + rnd() * 0.45, { f0: f, f1: f * 1.5, glide: 0.035, a: 0.003, d: 0.04, v: 0.15 + rnd() * 0.2, dest: o });
      }
    } },
    step: { dur: 0.22, gain: 0.512, rev: 0.04, fn: function (g, t, o) {
      blip(g, t, { f0: 105, f1: 58, glide: 0.07, a: 0.005, d: 0.17, v: 1, dest: o });
      burst(g, t, { ft: 'lowpass', f0: 480, q: 0.7, a: 0.004, d: 0.13, v: 0.7, dest: o });
      burst(g, t, { ft: 'bandpass', f0: 1500, q: 0.8, a: 0.003, d: 0.05, v: 0.14, dest: o });
    } },
    stamp: { dur: 0.24, gain: 0.603, rev: 0.05, fn: function (g, t, o) {
      burst(g, t, { ft: 'bandpass', f0: 950, q: 1, a: 0.001, d: 0.045, v: 1, dest: o });
      blip(g, t, { f0: 150, f1: 68, glide: 0.07, a: 0.002, d: 0.14, v: 1, dest: o });
      burst(g, t + 0.012, { ft: 'highpass', f0: 4000, q: 0.7, a: 0.004, d: 0.05, v: 0.25, dest: o });
    } },
    shock: { dur: 1.5, gain: 0.42, rev: 0.3, fn: function (g, t, o) {
      var ctx = g.ctx, H = t + 0.28, i;                          // 0.28 s reverse swell, then the hit
      var n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), na = ctx.createGain();
      n.buffer = g.noise; n.loop = true;
      bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(500, t);
      bp.frequency.exponentialRampToValueAtTime(3200, H);
      na.gain.setValueAtTime(0.002, t);
      na.gain.exponentialRampToValueAtTime(0.55, H);
      na.gain.linearRampToValueAtTime(0, H + 0.03);
      n.connect(bp); bp.connect(na); na.connect(o);
      n.start(t, rnd() * 1.5); n.stop(H + 0.05);
      var lp = ctx.createBiquadFilter(), sa = ctx.createGain(), sc = [55, 61, 66];
      lp.type = 'lowpass'; lp.Q.value = 1;
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.exponentialRampToValueAtTime(2400, H);
      sa.gain.setValueAtTime(0.002, t);
      sa.gain.exponentialRampToValueAtTime(0.3, H);
      sa.gain.linearRampToValueAtTime(0, H + 0.03);
      for (i = 0; i < sc.length; i++) {
        var so = ctx.createOscillator();
        so.type = 'sawtooth';
        so.frequency.setValueAtTime(mtof(sc[i]), t);
        so.frequency.exponentialRampToValueAtTime(mtof(sc[i] + 1), H);
        so.connect(lp); so.start(t); so.stop(H + 0.05);
      }
      lp.connect(sa); sa.connect(o);
      var hl = ctx.createBiquadFilter(), ha = ctx.createGain(), hc = [48, 54, 60, 61, 66, 71];
      hl.type = 'lowpass'; hl.Q.value = 1.5;
      hl.frequency.setValueAtTime(4200, H);
      hl.frequency.exponentialRampToValueAtTime(500, H + 1.0);
      ha.gain.setValueAtTime(0, H);
      ha.gain.linearRampToValueAtTime(0.3, H + 0.004);
      ha.gain.exponentialRampToValueAtTime(0.0001, H + 1.15);
      for (i = 0; i < hc.length; i++) {
        var ho = ctx.createOscillator();
        ho.type = i % 2 ? 'sawtooth' : 'square';
        ho.frequency.value = mtof(hc[i]);
        ho.detune.value = (i - 2.5) * 4;
        ho.connect(hl); ho.start(H); ho.stop(H + 1.2);
      }
      hl.connect(ha); ha.connect(o);
      blip(g, H, { f0: 85, f1: 36, glide: 0.3, a: 0.003, d: 0.6, v: 0.9, dest: o });
      burst(g, H, { ft: 'bandpass', f0: 1900, q: 0.8, a: 0.001, d: 0.12, v: 0.7, dest: o });
    } },
    sparkle: { dur: 1.05, gain: 0.811, rev: 0.35, fn: function (g, t, o) {
      var ns = [84, 88, 91, 95, 98, 100, 103], i;
      for (i = 0; i < ns.length; i++) {
        var nt = t + i * 0.055, f = mtof(ns[i]) * (1 + (rnd() - 0.5) * 0.006);
        blip(g, nt, { f0: f, a: 0.002, d: 0.5, v: 0.5 - i * 0.03, dest: o });
        blip(g, nt, { f0: f * 2.01, a: 0.001, d: 0.18, v: 0.12, dest: o });
      }
      burst(g, t, { ft: 'highpass', f0: 8000, q: 0.7, a: 0.05, d: 0.6, v: 0.08, dest: o });
    } },
    evil: { dur: 1.25, gain: 0.404, rev: 0.25, fn: function (g, t, o) {
      var ctx = g.ctx, lp = ctx.createBiquadFilter(), a = ctx.createGain(), ns = [36, 37, 42, 43], i;
      lp.type = 'lowpass'; lp.Q.value = 3;
      lp.frequency.setValueAtTime(140, t);
      lp.frequency.exponentialRampToValueAtTime(1500, t + 1.0);
      a.gain.setValueAtTime(0.002, t);
      a.gain.exponentialRampToValueAtTime(0.5, t + 1.0);
      a.gain.linearRampToValueAtTime(0, t + 1.2);
      for (i = 0; i < ns.length; i++) {
        var os = ctx.createOscillator();
        os.type = 'sawtooth'; os.frequency.value = mtof(ns[i]); os.detune.value = (i - 1.5) * 9;
        os.connect(lp); os.start(t); os.stop(t + 1.25);
      }
      lp.connect(a); a.connect(o);
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 8.5; lg.gain.value = 0.18;
      lfo.connect(lg); lg.connect(a.gain);
      lfo.start(t); lfo.stop(t + 1.25);
      var sub = ctx.createOscillator(), sa = ctx.createGain();
      sub.frequency.value = mtof(36);
      sa.gain.setValueAtTime(0.002, t);
      sa.gain.exponentialRampToValueAtTime(0.6, t + 1.0);
      sa.gain.linearRampToValueAtTime(0, t + 1.2);
      sub.connect(sa); sa.connect(o);
      sub.start(t); sub.stop(t + 1.25);
      burst(g, t + 0.3, { ft: 'bandpass', f0: 400, f1: 2400, glide: 0.7, q: 1.5, a: 0.65, d: 0.1, v: 0.25, dest: o });
    } },
    ding: { dur: 0.95, gain: 0.476, rev: 0.25, fn: function (g, t, o) {
      var ns = [[83, 0], [88, 0.085]], i;
      for (i = 0; i < 2; i++) {
        var nt = t + ns[i][1], f = mtof(ns[i][0]);
        blip(g, nt, { f0: f, a: 0.002, d: 0.7, v: 0.8, dest: o });
        blip(g, nt, { f0: f * 3, a: 0.001, d: 0.25, v: 0.18, dest: o });
        blip(g, nt, { f0: f * 5.4, a: 0.001, d: 0.08, v: 0.08, dest: o });
        burst(g, nt, { ft: 'bandpass', f0: 6200, q: 4, a: 0.0005, d: 0.03, v: 0.5, dest: o });
      }
    } },
    select: { dur: 0.08, gain: 0.48, rev: 0.02, fn: function (g, t, o) {
      blip(g, t, { type: 'triangle', f0: 880, a: 0.002, d: 0.055, v: 1, dest: o });
      blip(g, t, { f0: 1760, a: 0.001, d: 0.03, v: 0.2, dest: o });
    } },
    confirm: { dur: 0.28, gain: 0.63, rev: 0.08, fn: function (g, t, o) {
      blip(g, t, { type: 'triangle', f0: 660, a: 0.003, d: 0.075, v: 0.9, dest: o });
      blip(g, t + 0.07, { type: 'triangle', f0: 990, a: 0.003, d: 0.17, v: 1, dest: o });
      blip(g, t + 0.07, { f0: 1980, a: 0.002, d: 0.1, v: 0.2, dest: o });
    } },
    back: { dur: 0.26, gain: 0.617, rev: 0.05, fn: function (g, t, o) {
      blip(g, t, { type: 'triangle', f0: 620, a: 0.003, d: 0.075, v: 0.9, dest: o });
      blip(g, t + 0.07, { type: 'triangle', f0: 415, a: 0.003, d: 0.15, v: 1, dest: o });
    } },
    page: { dur: 0.3, gain: 0.877, rev: 0.04, sweep: 0.3, fn: function (g, t, o) {
      var ctx = g.ctx, n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), a = ctx.createGain();
      n.buffer = g.noise; n.loop = true;
      bp.type = 'bandpass'; bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(1400, t);
      bp.frequency.exponentialRampToValueAtTime(4300, t + 0.2);
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(0.8, t + 0.02);
      a.gain.linearRampToValueAtTime(0.35, t + 0.065);            // paper flutter
      a.gain.linearRampToValueAtTime(0.95, t + 0.105);
      a.gain.linearRampToValueAtTime(0.3, t + 0.145);
      a.gain.linearRampToValueAtTime(0.6, t + 0.18);
      a.gain.exponentialRampToValueAtTime(0.0001, t + 0.27);
      n.connect(bp); bp.connect(a); a.connect(o);
      n.start(t, rnd() * 1.5); n.stop(t + 0.3);
      burst(g, t + 0.2, { ft: 'highpass', f0: 3000, q: 0.7, a: 0.001, d: 0.035, v: 0.45, dest: o });
    } },
    clock: { dur: 0.62, gain: 0.974, rev: 0.05, fn: function (g, t, o) {
      burst(g, t, { ft: 'bandpass', f0: 3200, q: 6, a: 0.0005, d: 0.02, v: 1, dest: o });
      blip(g, t, { f0: 2100, a: 0.0005, d: 0.012, v: 0.4, dest: o });
      burst(g, t + 0.42, { ft: 'bandpass', f0: 2000, q: 6, a: 0.0005, d: 0.026, v: 0.95, dest: o });
      blip(g, t + 0.42, { f0: 1300, a: 0.0005, d: 0.016, v: 0.4, dest: o });
    } }
  };

  // the single one-shot code path (live + offline)
  function playSfx(g, name, t, opts) {
    var def = SFX[name];
    if (!def) return;
    var ctx = g.ctx, out = ctx.createGain(), last = out, send = null;
    var pan = clamp(+opts.pan || 0, -1, 1);
    out.gain.value = def.gain * (opts.gain == null ? 1 : +opts.gain);
    if (ctx.createStereoPanner && (pan !== 0 || def.sweep)) {
      var p = ctx.createStereoPanner();
      if (def.sweep) {
        p.pan.setValueAtTime(clamp(pan - def.sweep, -1, 1), t);
        p.pan.linearRampToValueAtTime(clamp(pan + def.sweep, -1, 1), t + def.dur);
      } else {
        p.pan.value = pan;
      }
      out.connect(p); last = p;
    }
    last.connect(g.sfxBus);
    if (def.rev) { send = ctx.createGain(); send.gain.value = def.rev; last.connect(send); send.connect(g.revIn); }
    def.fn(g, t, out);
    if (g.live) {
      setTimeout(function () {
        try { out.disconnect(); if (last !== out) last.disconnect(); if (send) send.disconnect(); } catch (e) { /* ignore */ }
      }, (def.dur + Math.max(0, t - ctx.currentTime) + 0.9) * 1000);
    }
  }

  /* ================================================================ offline */

  function offlineCtx(seconds) {
    var OAC = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!OAC) throw new Error('OfflineAudioContext not available');
    var sr = 44100;
    return new OAC(2, Math.max(1, Math.ceil(seconds * sr)), sr);
  }

  function renderGraph(octx, build) {
    return new Promise(function (resolve, reject) {
      try {
        var p = octx.startRendering();
        if (p && typeof p.then === 'function') p.then(resolve, reject);
        else octx.oncomplete = function (e) { resolve(e.renderedBuffer); };
      } catch (e) { reject(e); }
    });
  }

  function scan(buf, thr, skip) {
    var n = buf.length, ch = buf.numberOfChannels, peak = 0, sum = 0, nan = false, first = -1, last = -1, c, i, d, v, a;
    for (c = 0; c < ch; c++) {
      d = buf.getChannelData(c);
      for (i = skip | 0; i < n; i++) {
        v = d[i];
        if (v !== v || v === Infinity || v === -Infinity) { nan = true; continue; }
        a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        sum += v * v;
        if (a > thr) { if (first < 0 || i < first) first = i; if (i > last) last = i; }
      }
    }
    return { peak: peak, sum: sum, count: n * ch, nan: nan, first: first, last: last, sr: buf.sampleRate };
  }

  // the offline renders never reject (a rejected promise would surface as an unhandledrejection):
  // failures are reported through the `error` field of the resolved object
  function fail(msg) { return { error: String(msg), peak: 0, rms: 0, nan: false, bars: 0, duration: 0 }; }

  function renderOffline(trackName, seconds, opts) {
    return new Promise(function (resolve) {
      try {
        if (!hasOwn.call(TRACKS, trackName)) return resolve(fail('unknown track: ' + trackName));
        var secs = clamp(typeof seconds === 'number' && seconds === seconds ? seconds : 20, 0.1, 240);
        var octx = offlineCtx(secs);
        reseed(12345);
        var g = buildGraph(octx, false);
        var s = makeSession(g, TRACKS[trackName], trackName);
        s.solo = opts && opts.solo ? String(opts.solo) : null;
        var steps = Math.ceil(secs / s.stepDur);
        for (var i = 0; i < steps; i++) scheduleStep(s, i, i * s.stepDur);
        renderGraph(octx).then(function (buf) {
          var r = scan(buf, 0.001), barSec = s.stepDur * 16;
          resolve({
            peak: r4(r.peak), rms: r4(Math.sqrt(r.sum / r.count)), nan: r.nan,
            bars: Math.round(secs / barSec * 100) / 100,
            barSeconds: r4(barSec), loopBars: s.def.bars, bpm: s.def.bpm, swing: s.def.swing, key: s.def.key, seconds: secs
          });
        }, function (e) { resolve(fail(e && e.message ? e.message : e)); });
      } catch (e) { resolve(fail(e && e.message ? e.message : e)); }
    });
  }

  function renderSfxOffline(name) {
    return new Promise(function (resolve) {
      try {
        if (!hasOwn.call(SFX, name)) return resolve(fail('unknown sfx: ' + name));
        var def = SFX[name];
        // a DynamicsCompressorNode needs ~50 ms after a context starts before it passes audio at unity gain,
        // so the sound is rendered after a silent lead-in and only that part is measured
        var lead = 0.3;
        var octx = offlineCtx(lead + def.dur + 0.7);
        reseed(777);
        var g = buildGraph(octx, false);
        playSfx(g, name, lead, { gain: 1, pan: 0 });
        renderGraph(octx).then(function (buf) {
          var r = scan(buf, 0.002, Math.floor(lead * buf.sampleRate)), rms = 0, c, i, d;
          if (r.last >= 0) {
            var sum = 0, n = 0;
            for (c = 0; c < buf.numberOfChannels; c++) {
              d = buf.getChannelData(c);
              for (i = r.first; i <= r.last; i++) { sum += d[i] * d[i]; n++; }
            }
            rms = Math.sqrt(sum / n);
          }
          resolve({ peak: r4(r.peak), rms: r4(rms), duration: r.last < 0 ? 0 : r4((r.last - r.first + 1) / r.sr), nan: r.nan });
        }, function (e) { resolve(fail(e && e.message ? e.message : e)); });
      } catch (e) { resolve(fail(e && e.message ? e.message : e)); }
    });
  }

  /* =============================================================== public API */

  var P5Audio = {
    version: '1.0.0',

    unlock: function () {
      try {
        if (!ctx) {
          var AC = global.AudioContext || global.webkitAudioContext;
          if (!AC) return false;
          var c = new AC(), g = buildGraph(c, true);
          g.musicVol.gain.value = MIX.music * cfg.music;
          g.sfxVol.gain.value = MIX.sfx * cfg.sfx;
          g.mute.gain.value = cfg.muted ? 0 : 1;
          ctx = c; graph = g;
          if (global.document && global.document.addEventListener) global.document.addEventListener('visibilitychange', onVisibility);
          timer = setInterval(tick, TICK_MS);
        }
        if (ctx.state !== 'running' && ctx.state !== 'closed' && ctx.resume) {
          var p = ctx.resume();
          if (p && p.catch) p.catch(noop);
        }
        return true;
      } catch (e) { noteError(e); return false; }
    },

    playTrack: function (name, opts) {
      try {
        if (!ctx || !graph) return;                                   // before unlock(): strict no-op
        if (!hasOwn.call(TRACKS, name)) return;
        if (session && session.name === name) return;
        wantTrack = name;
        wantFade = opts && opts.fade != null ? clamp(+opts.fade || 0, 0, 20) : 0.6;
        if (ctx.state === 'running') startPending();                  // else: starts as soon as the context runs
      } catch (e) { noteError(e); }
    },

    stopTrack: function (opts) {
      try {
        wantTrack = null;
        if (!ctx || !graph || !session) return;
        var fade = opts && opts.fade != null ? clamp(+opts.fade || 0, 0, 20) : 0.4;
        fadeOut(session, fade);
        session = null;
      } catch (e) { noteError(e); }
    },

    currentTrack: function () { return session ? session.name : null; },

    sfx: function (name, opts) {
      try {
        if (!ready()) return;
        if (!hasOwn.call(SFX, name)) return;
        var o = opts || {};
        // never start inside the first 80 ms of the context's life: the limiter's start-up dip would soften the sound
        var t0 = Math.max(ctx.currentTime + 0.01, 0.08);
        playSfx(graph, name, t0 + clamp(+o.when || 0, 0, 30), {
          gain: clamp(o.gain == null ? 1 : +o.gain || 0, 0, 4),
          pan: clamp(+o.pan || 0, -1, 1)
        });
      } catch (e) { noteError(e); }
    },

    duck: function (seconds, depth) {
      try {
        if (!ready()) return;
        var d = clamp(depth == null ? 0.6 : +depth || 0, 0, 1);
        var h = clamp(seconds == null ? 0.5 : +seconds || 0, 0, 60);
        var p = graph.duck.gain, now = ctx.currentTime;
        hold(p, now);
        p.setTargetAtTime(1 - d, now, 0.025);
        p.setTargetAtTime(1, now + Math.max(0.05, h), 0.3);
      } catch (e) { noteError(e); }
    },

    setMusicVolume: function (v) {
      try {
        if (typeof v !== 'number' || v !== v) return;
        cfg.music = clamp(v, 0, 1);
        if (graph) graph.musicVol.gain.setTargetAtTime(MIX.music * cfg.music, ctx.currentTime, 0.02);
      } catch (e) { noteError(e); }
    },

    setSfxVolume: function (v) {
      try {
        if (typeof v !== 'number' || v !== v) return;
        cfg.sfx = clamp(v, 0, 1);
        if (graph) graph.sfxVol.gain.setTargetAtTime(MIX.sfx * cfg.sfx, ctx.currentTime, 0.02);
      } catch (e) { noteError(e); }
    },

    setMuted: function (b) {
      try {
        cfg.muted = !!b;
        if (graph) graph.mute.gain.setTargetAtTime(cfg.muted ? 0 : 1, ctx.currentTime, 0.015);
      } catch (e) { noteError(e); }
    },

    isMuted: function () { return cfg.muted; },

    renderOffline: renderOffline,
    renderSfxOffline: renderSfxOffline,

    debug: function () {
      return {
        hasContext: !!ctx, state: ctx ? ctx.state : 'none', time: ctx ? ctx.currentTime : 0,
        track: session ? session.name : null, wantTrack: wantTrack,
        steps: stats.steps, starts: stats.starts, resyncs: stats.resyncs,
        errors: stats.errors, lastError: stats.lastError
      };
    }
  };

  global.P5Audio = P5Audio;
})(typeof window !== 'undefined' ? window : this);
