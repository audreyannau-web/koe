/* Koe — my Japanese kin. Part 1: state, dates, scoring, voice. */
(function () {
'use strict';
var DAYS = window.KOE_DAYS || [];
var PHRASES = {};
DAYS.forEach(function (d) { d.phrases.forEach(function (p) { PHRASES[p.id] = { p: p, day: d.n }; }); });
var DEADLINE = '2027-01-30';
var TOTAL = DAYS.length;

/* ---------------- storage ---------------- */
var K = { prog: 'koe.progress.v1', srs: 'koe.srs.v1', extra: 'koe.extra.v1' };
function read(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v || def; } catch (e) { return def; } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

var state = {
  prog: read(K.prog, { start: today(), done: {}, streak: 0, best: 0, last: '' }),
  srs: read(K.srs, {}),
  extra: read(K.extra, { coins: 0, owned: [], theme: 'cream', micMode: 'auto', games: 0, sessions: 0, acc: [], badges: [] })
};
if (!state.extra.coins && state.extra.coins !== 0) state.extra.coins = 0;
if (!state.extra.owned) state.extra.owned = [];
if (!state.extra.acc) state.extra.acc = [];
if (!state.extra.theme) state.extra.theme = 'cream';
if (!state.extra.micMode) state.extra.micMode = 'auto';

function saveProg() { write(K.prog, state.prog); }
function saveSrs() { write(K.srs, state.srs); }
function saveExtra() { write(K.extra, state.extra); }

/* ---------------- dates ---------------- */
function pad(n) { return (n < 10 ? '0' : '') + n; }
function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function toDate(s) { var a = String(s).split('-').map(Number); return new Date(a[0], (a[1] || 1) - 1, a[2] || 1); }
function dayNum(s) { var d = toDate(s); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000); }
function shift(s, n) { var d = toDate(s); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
var MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
var DOW = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function longDate(s) { var d = toDate(s); return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; }
function shortDate(s) { var d = toDate(s); return d.getDate() + ' ' + MON[d.getMonth()].slice(0, 3); }
function daysToDeadline() { return dayNum(DEADLINE) - dayNum(today()); }

/* ---------------- course helpers ---------------- */
function dayData(n) { return DAYS[Math.min(TOTAL, Math.max(1, n)) - 1]; }
function nextDay() { for (var i = 1; i <= TOTAL; i++) if (!state.prog.done[i]) return i; return TOTAL; }
function isDone(n) { return !!state.prog.done[n]; }
function allPhrases() { var out = []; DAYS.forEach(function (d) { d.phrases.forEach(function (p) { out.push(p); }); }); return out; }
function metPhrases() {
  var out = [];
  DAYS.forEach(function (d) {
    if (!isDone(d.n)) return;
    d.phrases.forEach(function (p) { out.push(p); });
  });
  return out;
}
function srsOf(id) { return state.srs[id] || [0, 0, 0, 0]; }
var IVL = [0, 1, 2, 4, 8, 16];
function srsUpdate(id, verdict, todayN) {
  var cur = srsOf(id), lvl = cur[0], reps = cur[2], again = cur[3];
  if (verdict === 'again') { lvl = 0; again += 1; }
  else { reps += 1; lvl = Math.min(5, lvl + (verdict === 'easy' ? 2 : 1)); }
  state.srs[id] = [lvl, todayN + IVL[lvl], reps, again];
  saveSrs();
}
function piles() {
  var rem = [], shaky = [], learn = [];
  allPhrases().forEach(function (p) {
    var v = state.srs[p.id];
    if (!v) { learn.push(p.id); return; }
    if (v[0] >= 3) rem.push(p.id); else shaky.push(p.id);
  });
  return { remembered: rem, shaky: shaky, learn: learn };
}
function dueList() {
  var t = dayNum(today());
  return Object.keys(state.srs).filter(function (id) { return PHRASES[id] && state.srs[id][1] <= t; })
    .sort(function (a, b) { return state.srs[a][1] - state.srs[b][1] || state.srs[a][0] - state.srs[b][0]; });
}
function markDay(n) {
  var t = today();
  if (state.prog.done[n]) return false;
  state.prog.done[n] = t;
  var y = shift(t, -1);
  if (state.prog.last === t) state.prog.streak = state.prog.streak || 1;
  else if (state.prog.last === y) state.prog.streak = state.prog.streak + 1;
  else state.prog.streak = 1;
  state.prog.last = t;
  state.prog.best = Math.max(state.prog.best || 0, state.prog.streak);
  if (!state.prog.start) state.prog.start = t;
  saveProg();
  return true;
}
function coins(n) {
  state.extra.coins = Math.max(0, (state.extra.coins || 0) + n);
  saveExtra();
  return n;
}
function noteAcc(score) {
  state.extra.acc.push(score);
  if (state.extra.acc.length > 60) state.extra.acc = state.extra.acc.slice(-60);
  state.extra.sessions = (state.extra.sessions || 0) + 1;
  saveExtra();
}

/* ---------------- pronunciation scoring ---------------- */
var SMALL = { 'ぁ': 'あ', 'ぃ': 'い', 'ぅ': 'う', 'ぇ': 'え', 'ぉ': 'お', 'ゃ': 'や', 'ゅ': 'ゆ', 'ょ': 'よ', 'ゎ': 'わ' };
function normKana(s) {
  s = String(s || '').toLowerCase();
  s = s.replace(/[\s\u3000]/g, '');
  s = s.replace(/[、。！？!?.,…・「」『』（）()~〜ー\-–—:;'"’“”]/g, '');
  s = s.replace(/[\u30a1-\u30f6]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); });
  s = s.replace(/[ぁぃぅぇぉゃゅょゎ]/g, function (c) { return SMALL[c] || c; });
  s = s.replace(/っ/g, '');
  s = s.replace(/は/g, 'わ').replace(/を/g, 'お').replace(/へ/g, 'え');
  s = s.replace(/(.)\1+/g, '$1');
  return s;
}
function splitMorae(kana) {
  var chars = String(kana || '').replace(/[\s\u3000]/g, '').split('');
  var out = [];
  for (var i = 0; i < chars.length; i++) {
    var c = chars[i];
    if ('ゃゅょぁぃぅぇぉ'.indexOf(c) >= 0 && out.length) { out[out.length - 1] += c; continue; }
    out.push(c);
  }
  return out;
}
function levenshtein(a, b) {
  var n = a.length, m = b.length;
  if (!n) return m; if (!m) return n;
  var prev = [], i, j;
  for (j = 0; j <= m; j++) prev[j] = j;
  for (i = 1; i <= n; i++) {
    var cur = [i];
    for (j = 1; j <= m; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[m];
}
function alignMorae(target, heard) {
  var n = target.length, m = heard.length;
  var dp = [];
  for (var i = 0; i <= n; i++) { dp[i] = [i]; }
  for (var j = 0; j <= m; j++) dp[0][j] = j;
  for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) {
    var cost = target[i - 1] === heard[j - 1] ? 0 : 1;
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
  }
  var status = new Array(n).fill('bad');
  i = n; j = m;
  while (i > 0 && j > 0) {
    var c = target[i - 1] === heard[j - 1] ? 0 : 1;
    if (dp[i][j] === dp[i - 1][j - 1] + c) { status[i - 1] = c === 0 ? 'ok' : 'bad'; i--; j--; }
    else if (dp[i][j] === dp[i - 1][j] + 1) { status[i - 1] = 'bad'; i--; }
    else { j--; }
  }
  while (i > 0) { status[i - 1] = 'bad'; i--; }
  return status;
}
function vowelsOf(kana) { return (normKana(kana).match(/[あいうえお]/g) || []).length; }
var GOOD = ['Clean. Copy that rhythm again tomorrow and it is yours.', 'That would be understood anywhere in Japan.', 'Good shape. Keep the vowels short and even like that.', 'Nice. Say it once more at speed, like you are not thinking about it.'];
var MID = ['Close enough to be understood. Once more with the audio, then alone.', 'Nearly there. Keep every beat the same length, no English stress.', 'You are getting it. The vowels matter more than the consonants.'];
var LOW = ['Not matched this time. Listen once, then copy it like a song.', 'Try again a little slower. Japanese is even, syllable by syllable.'];

/* ---------------- accent coaching engine ---------------- */
function phraseParts(p) {
  var mor = (p && p.morae) || [];
  var ks = splitMorae((p && p.kana) || '');
  if (mor.length && mor.length === ks.length) {
    return mor.map(function (m, i) { return { k: m.k || ks[i], r: m.r || ks[i] }; });
  }
  return ks.map(function (k) { return { k: k, r: k }; });
}
function alignParts(tMor, hMor) {
  var n = tMor.length, m = hMor.length, i, j;
  var dp = [];
  for (i = 0; i <= n; i++) dp[i] = [i];
  for (j = 0; j <= m; j++) dp[0][j] = j;
  for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) {
    var cost = tMor[i - 1] === hMor[j - 1] ? 0 : 1;
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
  }
  var out = [];
  for (i = 0; i < n; i++) out.push({ st: 'bad', heard: '' });
  i = n; j = m;
  while (i > 0 && j > 0) {
    var c = tMor[i - 1] === hMor[j - 1] ? 0 : 1;
    if (dp[i][j] === dp[i - 1][j - 1] + c) { out[i - 1] = { st: c === 0 ? 'ok' : 'bad', heard: hMor[j - 1] }; i--; j--; }
    else if (dp[i][j] === dp[i - 1][j] + 1) { out[i - 1] = { st: 'bad', heard: '' }; i--; }
    else { j--; }
  }
  return out;
}
function accentGuide(p) {
  var parts = phraseParts(p);
  var kana = (p && p.kana) || '', jp = (p && p.jp) || '';
  var g = { beats: parts.length, rhythm: '', pitch: '', small: [], drill: '' };
  g.rhythm = parts.length + ' beats, every one the same length: ' + parts.map(function (x) { return x.r; }).join(' · ') + '. No beat gets punched harder than the next.';
  g.pitch = /か$/.test(kana) ? 'A question, so the last beat lifts — the ka goes up and the rest stays flat.' : 'Not a question, so it stays flat and settles down on the last beat. Do not lift the end.';
  if (/です|ます/.test(kana)) g.small.push('desu / masu: the u is nearly silent. Say "des", "mas" — not "desoo".');
  if (kana.indexOf('っ') >= 0) g.small.push('The っ is a held beat: stop the sound for a moment, then release the next one.');
  if (kana.indexOf('ん') >= 0) g.small.push('ん is a full beat on its own — one hum, never skipped.');
  if (/ou|uu|oo|ee/.test(jp)) g.small.push('There is a long vowel in here: hold it for two beats, do not clip it short.');
  if (/r/.test(jp)) g.small.push('The Japanese r is one light tap of the tongue, between r and l — like the tt in "butter".');
  if (!g.small.length) g.small.push('Keep the vowels short and pure — no English diphthongs sliding around.');
  g.drill = 'Hear it twice at slow speed, copy it like a song, then say it once with the audio and once without.';
  return g;
}
function buildCoach(p, aligned, info) {
  var parts = phraseParts(p);
  var kana = (p && p.kana) || '', jp = (p && p.jp) || '';
  var heard = info.heard || '';
  var missed = [];
  aligned.forEach(function (a, i) { if (a.st !== 'ok' && parts[i]) missed.push(parts[i]); });
  var fixes = [], next = [];
  var score = info.score || 0;
  if (!heard) {
    fixes.push('Speak a little louder and start right after the tap — the mic is already listening.');
  } else {
    if (missed.length && missed.length <= 3) {
      fixes.push('Say ' + missed.map(function (m) { return '「' + m.k + '」(' + m.r + ')'; }).join(' and ') + ' alone three times, then slot it back into the line.');
    } else if (missed.length) {
      var half = Math.ceil(parts.length / 2);
      fixes.push('Too many beats slipped. Take it in two halves: ' + parts.slice(0, half).map(function (m) { return m.r; }).join('-') + ' … ' + parts.slice(half).map(function (m) { return m.r; }).join('-') + '.');
    }
    if (info.tv && info.hv && info.hv < info.tv - 1) fixes.push('You clipped ' + (info.tv - info.hv) + ' beat' + ((info.tv - info.hv) > 1 ? 's' : '') + '. Count ' + info.tv + ' on your fingers, one per beat, all equal.');
    if (info.tv && info.hv && info.hv > info.tv + 1) fixes.push('You stretched it — ' + info.hv + ' beats where the line has ' + info.tv + '. One vowel, one beat.');
    if (/です|ます/.test(kana) && score < 90) fixes.push('Let the u die: "des", "mas". Say it that way five times, then back in the line.');
    if (kana.indexOf('っ') >= 0 && score < 90) fixes.push('Hold the っ — a hair of silence, then release clean. Do not swallow it.');
    if (/r/.test(jp) && /l/.test(heard)) fixes.push('Your r came out as an English l. One tap of the tongue: "butter", not "letter".');
    if (!fixes.length) fixes.push('Nothing to fix. Say it once more at full speed, then once with the audio off.');
  }
  if (score < 65) next.push('Hear it at slow speed twice and copy it like a song — same beat every time.');
  else if (score < 85) next.push('Say the missed beat alone, then the whole line, then the whole line at speed.');
  else next.push('Speed it up about 10% and keep it even — that is the pace people actually use.');
  if (score < 85) next.push('Record once more aiming for ' + Math.min(95, Math.round(score + 15)) + '% or better.');
  else if (p && p.casual) next.push('Now try the local version above — that is how people really say it.');
  else next.push('Say it once with your eyes off the screen — that is the real test.');
  return { fixes: fixes.slice(0, 2), next: next.slice(0, 2) };
}
function scorePhrase(phrase, heard) {
  var parts = phraseParts(phrase);
  var targetKana = phrase.kana || '';
  var tMor = parts.map(function (x) { return normKana(x.k); });
  var hMor = splitMorae(heard).map(normKana);
  var tn = normKana(targetKana), hn = normKana(heard);
  var tChars = tn.split(''), hChars = hn.split('');
  var tv = vowelsOf(targetKana), hv = vowelsOf(heard);
  if (!hn) {
    var zero = { score: 0, verdict: 'missed', heard: '', morae: parts, status: parts.map(function () { return 'bad'; }), parts: parts.map(function () { return { st: 'bad', heard: '' }; }), okCount: 0, total: parts.length, tv: tv, hv: 0 };
    zero.coach = buildCoach(phrase, zero.parts, zero);
    zero.tips = ['Nothing came through. Tap the mic, then speak straight away.'].concat(zero.coach.fixes);
    return zero;
  }
  var aligned = alignParts(tMor, hMor);
  var okCount = 0;
  aligned.forEach(function (a) { if (a.st === 'ok') okCount++; });
  var moraPct = parts.length ? okCount / parts.length * 100 : 0;
  var dist = levenshtein(tChars, hChars);
  var charPct = Math.max(0, 1 - dist / Math.max(tChars.length, hChars.length, 1)) * 100;
  var score = Math.round(0.45 * charPct + 0.55 * moraPct);
  if (parts.length && okCount === parts.length) score = Math.max(score, 88);
  score = Math.max(0, Math.min(100, score));
  var verdict = score >= 85 ? 'clean' : score >= 65 ? 'close' : score >= 40 ? 'shaky' : 'missed';
  var info = { score: score, heard: heard, tv: tv, hv: hv };
  var coach = buildCoach(phrase, aligned, info);
  var pool = verdict === 'clean' ? GOOD : verdict === 'close' ? MID : LOW;
  var tips = [pool[phrase.jp.length % pool.length]].concat(coach.fixes);
  return { score: score, verdict: verdict, tips: tips, heard: heard, morae: parts, status: aligned.map(function (a) { return a.st; }), parts: aligned, okCount: okCount, total: parts.length, tv: tv, hv: hv, coach: coach, kanji: /[\u4e00-\u9fff]/.test(heard) };
}

/* ---------------- voice ---------------- */
var Voice = {
  voices: [], ja: null, ready: false,
  init: function () {
    if (typeof speechSynthesis === 'undefined') return;
    var self = this;
    var load = function () {
      self.voices = speechSynthesis.getVoices() || [];
      var ja = self.voices.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf('ja') === 0; });
      self.ja = ja.filter(function (v) { return /kyoko|otoya|o-ren|nanami|haruka|ayumi/i.test(v.name); })[0] || ja[0] || null;
      self.ready = !!self.ja;
    };
    load();
    speechSynthesis.onvoiceschanged = load;
  },
  has: function () { return !!(this.ja || (this.init(), this.ja)); },
  say: function (text, rate, onEnd) {
    if (typeof speechSynthesis === 'undefined' || !text) { if (onEnd) onEnd(); return false; }
    if (!this.ja) this.init();
    if (!this.ja) { if (onEnd) onEnd(); return false; }
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.voice = this.ja; u.lang = this.ja.lang || 'ja-JP'; u.rate = rate || 0.9; u.pitch = (window.KOE_PITCH || 1);
      if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
      speechSynthesis.speak(u);
      return true;
    } catch (e) { if (onEnd) onEnd(); return false; }
  },
  sayMany: function (list, onEnd) {
    if (!this.ja) this.init();
    if (!this.ja) { if (onEnd) onEnd(); return false; }
    var i = 0, self = this;
    var next = function () {
      if (i >= list.length) { if (onEnd) onEnd(); return; }
      var item = list[i++];
      var u = new SpeechSynthesisUtterance(item.text);
      u.voice = self.ja; u.lang = self.ja.lang || 'ja-JP'; u.rate = item.rate || 0.85; u.pitch = (window.KOE_PITCH || 1);
      u.onend = next; u.onerror = next;
      speechSynthesis.speak(u);
    };
    try { speechSynthesis.cancel(); } catch (e) {}
    next();
    return true;
  },
  stop: function () { try { speechSynthesis.cancel(); } catch (e) {} }
};

/* ---------------- microphone ---------------- */
var SRClass = (typeof window !== 'undefined') && (window.SpeechRecognition || window.webkitSpeechRecognition);
var Mic = {
  supported: !!SRClass,
  primed: false,
  fails: 0,
  permission: 'unknown',
  prime: function () {
    var self = this;
    if (this.primed) return Promise.resolve(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { this.primed = true; return Promise.resolve(true); }
    return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) {
      st.getTracks().forEach(function (t) { t.stop(); });
      self.primed = true; self.permission = 'granted';
      return true;
    }).catch(function (e) {
      self.permission = (e && e.name) || 'denied';
      return false;
    });
  },
  listen: function (cb) {
    if (!SRClass) { cb({ ok: false, error: 'unsupported' }); return; }
    var self = this;
    try { Voice.stop(); } catch (e) {}
    var rec, done = false, finalText = '', alts = [], wd = null, got = false;
    var finish = function (payload) {
      if (done) return; done = true;
      if (wd) clearTimeout(wd);
      cb(payload);
    };
    try { rec = new SRClass(); } catch (e) { finish({ ok: false, error: 'unsupported' }); return; }
    rec.lang = 'ja-JP';
    rec.continuous = false;
    rec.interimResults = true;
    try { rec.maxAlternatives = 3; } catch (e) {}
    rec.onstart = function () { got = true; };
    rec.onaudiostart = function () { got = true; };
    rec.onresult = function (ev) {
      var res = ev.results[ev.results.length - 1];
      if (!res) return;
      var list = [];
      for (var i = 0; i < res.length; i++) if (res[i] && res[i].transcript) list.push(String(res[i].transcript));
      if (!list.length) return;
      if (res.isFinal) { finalText = list[0]; alts = list; finish({ ok: true, text: finalText, alts: alts }); }
      else { finalText = list[0]; alts = list; }
    };
    rec.onerror = function (ev) {
      var code = (ev && ev.error) || 'error';
      if (code === 'no-speech' && finalText) { finish({ ok: true, text: finalText, alts: alts }); return; }
      finish({ ok: false, error: code });
    };
    rec.onend = function () {
      if (finalText) finish({ ok: true, text: finalText, alts: alts });
      else finish({ ok: false, error: got ? 'empty' : 'blocked' });
    };
    /* watchdog: never stop() the session — cutting a session is what makes
       later sessions deaf on iOS. Just report and let it end on its own. */
    wd = setTimeout(function () { finish({ ok: false, error: 'timeout' }); }, 14000);
    try { rec.start(); } catch (e) { finish({ ok: false, error: 'blocked' }); }
  }
};

/* ---------------- recorder (always works) ---------------- */
var Rec = {
  stream: null, mr: null, chunks: [], url: null, supported: !!(navigator.mediaDevices && window.MediaRecorder),
  start: function () {
    var self = this;
    return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) {
      self.stream = st;
      var type = '';
      ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm'].forEach(function (t) {
        if (!type && window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) type = t;
      });
      self.chunks = [];
      self.mr = type ? new MediaRecorder(st, { mimeType: type }) : new MediaRecorder(st);
      self.mr.ondataavailable = function (e) { if (e.data && e.data.size) self.chunks.push(e.data); };
      self.mr.start();
      return true;
    }).catch(function () { return false; });
  },
  stop: function () {
    var self = this;
    return new Promise(function (res) {
      if (!self.mr || self.mr.state === 'inactive') { res(null); return; }
      self.mr.onstop = function () {
        var blob = new Blob(self.chunks, { type: self.chunks[0] ? self.chunks[0].type : 'audio/mp4' });
        self.blob = blob;
        if (self.url) URL.revokeObjectURL(self.url);
        self.url = URL.createObjectURL(blob);
        if (self.stream) { self.stream.getTracks().forEach(function (t) { t.stop(); }); self.stream = null; }
        res(self.url);
      };
      try { self.mr.stop(); } catch (e) { res(null); }
    });
  }
};

window.KOE = { DAYS: DAYS, PHRASES: PHRASES, state: state, Voice: Voice, Mic: Mic, Rec: Rec,
  scorePhrase: scorePhrase, phraseParts: phraseParts, accentGuide: accentGuide, buildCoach: buildCoach, today: today, dayNum: dayNum, shift: shift, longDate: longDate, shortDate: shortDate,
  dayData: dayData, nextDay: nextDay, isDone: isDone, metPhrases: metPhrases, allPhrases: allPhrases,
  srsOf: srsOf, srsUpdate: srsUpdate, piles: piles, dueList: dueList, markDay: markDay, coins: coins, noteAcc: noteAcc,
  saveExtra: saveExtra, saveProg: saveProg, saveSrs: saveSrs, TOTAL: TOTAL, DEADLINE: DEADLINE, daysToDeadline: daysToDeadline,
  IVL: IVL, pad: pad };
})();
/* Koe — Part 2: shell, today, lesson phrase stage. */
(function () {
'use strict';
var K = window.KOE, S = K.state, DAYS = K.DAYS;
var PHRASES = K.PHRASES, phraseParts = K.phraseParts, accentGuide = K.accentGuide, buildCoach = K.buildCoach;
var ui = { view: 'today', L: null, call: null, game: null, listening: false, micError: '', recState: '', recUrl: '', banner: null, toast: null, tick: 0 };
var root = document.getElementById('root');

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
function toast(msg) { ui.toast = msg; render(); setTimeout(function () { if (ui.toast === msg) { ui.toast = null; render(); } }, 1600); }

/* ---------------- shell ---------------- */
var ICON = {
  today: '<path d="M4 5.5h16M4 12h16M4 18.5h10"/>',
  practise: '<path d="M12 4.5 14.6 10l5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 10.8 9.4 10Z"/>',
  revise: '<path d="M4.5 12a7.5 7.5 0 1 1 2.6 5.7M4.5 7v5h5"/>',
  progress: '<path d="M4 19V9m5 10V5m5 14v-7m5 7V8"/>'
};
function tabs() {
  var v = (ui.view === 'lesson' || ui.view === 'call' || ui.view === 'live' || ui.view === 'settings') ? 'today' : ui.view;
  var items = [['today', 'Today'], ['practise', 'Practise'], ['revise', 'Revise'], ['progress', 'Progress']];
  return '<nav class="tabs"><div class="inner">' + items.map(function (it) {
    return '<button class="tab' + (v === it[0] ? ' on' : '') + '" data-a="tab:' + it[0] + '">' +
      '<svg viewBox="0 0 24 24">' + ICON[it[0]] + '</svg>' + it[1] + '</button>';
  }).join('') + '</div></nav>';
}
function header() {
  var d = K.nextDay(), streak = S.prog.streak || 0;
  return '<div class="hdr"><span class="brand">Koe: My Japanese Kin</span>' +
    '<span class="meta">day ' + d + ' of ' + K.TOTAL + (streak ? ' · ' + streak + ' day streak' : '') + '</span></div>';
}
function micBanner() {
  if (S.extra.micMode === 'record') {
    return '<div class="banner"><span>👂</span><span><b>Koe scores your recording herself.</b> iPhone Safari can\'t hear speech reliably (a known Apple bug), so Koe records you and then listens back: length, evenness, pitch, flow. You never mark your own voice. <button class="btn ghost" style="padding:0;font-size:13px;text-decoration:underline" data-a="mic:retry">Try voice scoring again</button></span></div>';
  }
  if (!K.Mic.supported) {
    return '<div class="banner"><span>🎙️</span><span><b>This browser can\'t score speech.</b> Say each line out loud with the audio, then mark it yourself. Everything else works.</span></div>';
  }
  if (ui.micError === 'denied' || ui.micError === 'not-allowed') {
    return '<div class="banner"><span>🎙️</span><span><b>The mic is blocked.</b> Tap the mic again and choose Allow, or turn Koe on in Settings › Safari › Microphone.</span></div>';
  }
  return '';
}

/* ---------------- today ---------------- */
function viewToday() {
  var n = K.nextDay(), d = K.dayData(n), done = K.isDone(n);
  var h = header();
  h += '<div class="eyebrow">' + esc(K.longDate(K.today())) + ' · week ' + d.week + ' of 5</div>';
  if (!done) {
    h += '<h1 class="title">' + esc(d.title) + '</h1>';
    h += '<p class="lede">Day ' + n + ' of ' + K.TOTAL + ' · talking to ' + esc(d.scenario.toLowerCase()) + ' · ' + d.phrases.length + ' phrases, about five minutes.</p>';
    h += '<div class="card"><ul class="plist">' + d.phrases.map(function (p) {
      return '<li><span class="jp">' + esc(p.jp) + '</span><span class="en">' + esc(p.en) + '</span></li>';
    }).join('') + '</ul></div>';
    h += micBanner();
    h += '<div class="stack">';
    h += '<button class="btn primary wide" data-a="start:' + n + '">Start day ' + n + '</button>';
    h += '<button class="btn wide" data-a="call">Call Koe — talk it through</button>';
    h += '<button class="btn wide" data-a="live">' + (window.KOE.getKey && window.KOE.getKey() ? 'Live tutor — say anything' : 'Live tutor (add a free key)') + '</button>';
    h += '<button class="btn ghost wide" data-a="talk:' + n + '">Skip straight to the conversation</button>';
    h += '</div>';
    var dl = K.daysToDeadline();
    if (dl > 0) h += '<p class="note">' + dl + ' days until 30 Jan. One lesson a day gets you there with a day spare.</p>';
  } else {
    var nd = K.dayData(Math.min(K.TOTAL, n));
    h += '<h1 class="title">Day ' + n + ' done</h1>';
    h += '<p class="lede">' + (S.prog.streak || 1) + ' day' + ((S.prog.streak || 1) > 1 ? 's' : '') + ' in a row. Your phrases are in the deck and come back on their own.</p>';
    h += '<div class="stat"><div class="box"><div class="n">' + (S.prog.streak || 0) + '</div><div class="l">streak</div></div>' +
      '<div class="box"><div class="n">' + Object.keys(S.prog.done).length + '</div><div class="l">days done</div></div>' +
      '<div class="box"><div class="n">' + (S.extra.coins || 0) + '</div><div class="l">coins</div></div></div>';
    h += micBanner();
    h += '<div class="stack">';
    h += '<button class="btn primary wide" data-a="call">Call Koe — free chat practice</button>';
    h += '<button class="btn wide" data-a="live">Live tutor</button>';
    h += '<button class="btn wide" data-a="tab:practise">Play the games</button>';
    h += '<button class="btn quiet wide" data-a="start:' + n + '">Redo day ' + n + '</button>';
    h += '</div>';
    if (n < K.TOTAL) {
      h += '<div class="eyebrow">Tomorrow</div><div class="card tight"><div class="row between"><div><div class="serif" style="font-size:17px">' + esc(K.dayData(n + 1).title) + '</div><div class="sub" style="font-size:13px;color:var(--ink-soft)">Day ' + (n + 1) + ' · ' + esc(K.dayData(n + 1).scenario) + '</div></div></div></div>';
    }
  }
  return h;
}

/* ---------------- lesson ---------------- */
function curPhrase(L) { return L.day.phrases[L.pi] || L.day.phrases[0]; }
function startLesson(n, skipToTalk) {
  var d = K.dayData(n);
  ui.view = 'lesson';
  ui.L = { n: n, day: d, stage: skipToTalk ? 'talk' : 'intro', pi: 0, fb: null, chat: [], ti: 0, earned: 0, turnOk: 0 };
  ui.micError = ''; ui.listening = false; ui.recState = ''; ui.recUrl = ''; ui.mark = {};
  if (skipToTalk) seedTalk();
  render();
}
var TUTOR_OK = [{ jp: 'はい、どうぞ。', en: 'Yes, here you go.' }, { jp: 'かしこまりました。', en: 'Certainly.' }, { jp: 'ああ、いいですね。', en: 'Ah, that is good.' }, { jp: 'はい、わかりました。', en: 'Yes, understood.' }, { jp: 'どうも。', en: 'Thanks.' }, { jp: 'ええ、だいじょうぶですよ。', en: 'Yes, that is fine.' }];
var TUTOR_AGAIN = [{ jp: 'すみません、もういちどおねがいします。', en: 'Sorry, one more time please.' }, { jp: 'え？もういちどいってください。', en: 'Hm? Say that again.' }, { jp: 'ゆっくりおねがいします。', en: 'Slowly, please.' }];

function seedTalk() {
  var L = ui.L;
  L.stage = 'talk'; L.ti = 0; L.chat = [{ who: 'tutor', jp: L.day.opener.jp, en: L.day.opener.en }];
  setTimeout(function () { K.Voice.sayMany([{ text: L.day.openerKana, rate: .8 }, { text: L.day.turns[0].cueKana, rate: .8 }]); }, 250);
}
function dots(total, i) {
  var h = '<div class="dots">';
  for (var j = 0; j < total; j++) h += '<span class="dot' + (j < i ? ' done' : j === i ? ' now' : '') + '"></span>';
  return h + '</div>';
}
function moraeRow(parts, status, tap, marks, heardArr) {
  var h = '<div class="morae">';
  parts.forEach(function (m, i) {
    var st = status ? status[i] : null;
    var mk = marks ? marks[i] : undefined;
    var cls = 'mora';
    if (tap) {
      cls += ' tap' + (mk === true ? ' ok' : mk === false ? ' bad' : ' none');
    } else {
      cls += st === 'ok' ? ' ok' : st === 'bad' ? ' bad' : '';
    }
    var said = (heardArr && heardArr[i] && heardArr[i] !== parts[i].k) ? '<span class="h">' + esc(heardArr[i]) + '</span>' : '';
    var inner = '<span class="k">' + esc(m.k) + '</span><span class="r">' + esc(m.r || '·') + '</span>' + said;
    h += tap ? '<button class="' + cls + '" data-a="part:' + i + '">' + inner + '</button>' : '<span class="' + cls + '">' + inner + '</span>';
  });
  return h + '</div>';
}
function guideCard(p) {
  if (!p) return '';
  var g = accentGuide(p);
  var h = '<div class="coach"><div class="coach-h">how a local says it</div>';
  h += '<div class="coach-row"><span class="coach-k">rhythm</span><span>' + esc(g.rhythm) + '</span></div>';
  h += '<div class="coach-row"><span class="coach-k">pitch</span><span>' + esc(g.pitch) + '</span></div>';
  g.small.forEach(function (x) { h += '<div class="coach-row"><span class="coach-k">sound</span><span>' + esc(x) + '</span></div>'; });
  h += '<div class="coach-row"><span class="coach-k">drill</span><span>' + esc(g.drill) + '</span></div>';
  return h + '</div>';
}
function localLine(p) {
  var c = p && p.casual;
  if (!c) return '';
  var h = '<div class="local"><div class="lh">local mode · what people actually say</div>';
  h += '<div class="row between" style="margin-top:5px"><div><div class="ljp">' + esc(c.jp) + '</div><div class="len">' + esc(c.en) + '</div></div><button class="chip" data-a="say:' + esc(c.kana) + '">🔊</button></div>';
  if (c.when) h += '<div class="lwhen">' + esc(c.when) + '</div>';
  return h + '</div>';
}
function activePhrase() {
  if (ui.call) {
    var C = ui.call;
    var ct = C.day.turns[Math.min(C.ti, C.day.turns.length - 1)];
    return PHRASES[ct.id] ? PHRASES[ct.id].p : null;
  }
  if (ui.drill) { var D = ui.drill; if (D.i < D.list.length) return PHRASES[D.list[D.i]] ? PHRASES[D.list[D.i]].p : null; }
  var L = ui.L;
  if (!L) return null;
  if (L.stage === 'talk') {
    var t = L.day.turns[Math.min(L.ti, L.day.turns.length - 1)];
    return PHRASES[t.id] ? PHRASES[t.id].p : null;
  }
  return curPhrase(L);
}
function markCard(p, note) {
  var parts = phraseParts(p);
  var marks = ui.mark || {};
  var ok = 0, marked = 0;
  parts.forEach(function (m, i) { if (marks[i] !== undefined) { marked++; if (marks[i]) ok++; } });
  var pct = marked ? Math.round(ok / parts.length * 100) : null;
  var h = '<div class="card tight" style="margin-top:14px">';
  h += '<div class="row between"><span class="pill">mark it yourself</span>' + (pct != null ? '<span class="heard"><b style="font-size:16px;color:var(--ink)">' + pct + '%</b> · ' + ok + '/' + parts.length + ' beats right</span>' : '<span class="heard">tap a beat</span>') + '</div>';
  if (note) h += '<p class="note" style="text-align:left;margin-top:8px">' + esc(note) + '</p>';
  h += moraeRow(parts, null, true, marks, null);
  h += '<div class="spread" style="margin-top:12px;flex-wrap:wrap">' +
    '<button class="chip" data-a="say:' + esc(p.kana) + '">🔊 Koe</button>' +
    (ui.recUrl ? '<button class="chip" data-a="play:rec">▶ you</button>' : '') +
    '<button class="chip" data-a="self:clean">all clean</button>' +
    '<button class="chip on" data-a="self:save">save ' + (pct == null ? 'mark' : pct + '%') + '</button></div>';
  h += '<p class="note" style="text-align:left;margin-top:8px">Tap once = right, twice = wrong, three times = undecided. Grey means you have not judged that beat yet.</p>';
  return h + '</div>';
}
function selfCard(p) {
  var hasRec = ui.recState === 'done' && ui.recUrl;
  if (ui.earsBusy) return window.KOE.earsBusyCard ? window.KOE.earsBusyCard() : '';
  if (hasRec) {
    if (ui.earsFail) return markCard(p, ui.earsFail + ' Mark this one yourself, just this once.');
    return '';
  }
  if (!ui.micError) return '';
  return markCard(p, 'The mic did not come through, so mark it yourself. Hear Koe once, then tap each beat.');
}
function selfSave() {
  var p = activePhrase();
  if (!p) return;
  var parts = phraseParts(p);
  var marks = ui.mark || {};
  var ok = 0;
  var status = parts.map(function (m, i) { var v = marks[i]; if (v) ok++; return v === true ? 'ok' : 'bad'; });
  var total = parts.length || 1;
  var score = Math.round(ok / total * 100);
  var verdict = score >= 85 ? 'clean' : score >= 65 ? 'close' : score >= 40 ? 'shaky' : 'missed';
  var fb = { self: true, score: score, verdict: verdict, status: status, morae: parts, okCount: ok, total: parts.length, heard: '' };
  fb.parts = status.map(function (x) { return { st: x, heard: '' }; });
  fb.coach = buildCoach(p, fb.parts, { score: score, heard: 'marked', tv: 0, hv: 0 });
  fb.tips = [verdict === 'clean' ? 'Marked clean — that is the shape to keep.' : 'Marked shaky. It comes back sooner, and the fix below is the one to work on.'].concat(fb.coach.fixes);
  K.noteAcc(score);
  ui.mark = {};
  if (ui.call) { if (K.callScored) K.callScored(ui.call, p, fb); else render(); return; }
  if (ui.drill) { ui.drill.fb = fb; ui.drill.earned += K.coins(verdict === 'clean' ? 2 : 1); render(); return; }
  var L = ui.L;
  if (!L) { render(); return; }
  L.fb = fb;
  L.earned += K.coins(verdict === 'clean' ? 3 : 2);
  if (L.stage === 'talk') { talkScored(fb); return; }
  render();
}

function scoreCard(fb, phrase) {
  if (!fb) return '';
  if (fb.ears && window.KOE.earsCard) return window.KOE.earsCard(fb, phrase);
  var parts = phraseParts(phrase || {});
  if (fb.self) {
    var cls0 = fb.score == null ? 'mid' : fb.score >= 85 ? 'good' : fb.score >= 65 ? 'mid' : 'low';
    var h0 = '<div class="card tight" style="margin-top:14px">';
    h0 += '<div class="row between"><span class="pill gold">self-marked</span><span class="heard">' + (fb.score != null ? 'you marked ' + fb.okCount + ' of ' + fb.total + ' beats right' : 'not counted') + '</span></div>';
    if (fb.score != null) {
      h0 += '<div class="score ' + cls0 + '"><div class="num">' + fb.score + '<span style="font-size:16px">%</span></div><div><div class="verdict">' + esc(fb.verdict || '') + '</div><div class="heard">' + esc(fb.verdict === 'clean' ? 'counted as clean' : 'counted as shaky — it comes back sooner') + '</div></div></div>';
      h0 += moraeRow(fb.morae || parts, fb.status, false, null, null);
    }
    if (fb.tips && fb.tips.length) h0 += '<ul class="tips">' + fb.tips.slice(0, 2).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
    if (fb.coach && fb.coach.next && fb.coach.next.length) h0 += nextBlock(fb.coach.next);
    return h0 + '</div>';
  }
  if (fb.unscored) {
    var hu = '<div class="card tight" style="margin-top:14px">';
    hu += '<div class="row between"><span class="pill warn">no clean score</span><span class="heard">I heard: ' + esc(fb.heard) + '</span></div>';
    hu += '<p class="note" style="text-align:left;margin-top:8px">Safari handed back kanji, so the syllable score would be guesswork. Judge it beat by beat instead:</p>';
    hu += '</div>';
    return hu + markCard(phrase, null);
  }
  var cls = fb.verdict === 'clean' ? 'good' : fb.verdict === 'close' ? 'mid' : 'low';
  var h = '<div class="card tight" style="margin-top:14px">';
  if (fb.ai) h += '<div class="row between"><span class="pill gold">ai estimate</span><span class="heard">Koe heard you · word match, not a pitch check</span></div>';
  h += '<div class="score ' + cls + '"><div class="num">' + fb.score + '<span style="font-size:16px">%</span></div><div><div class="verdict">' + esc(fb.verdict) + (fb.total ? ' · ' + fb.okCount + '/' + fb.total + ' beats' : '') + '</div><div class="heard">' + (fb.heard ? 'I heard: ' + esc(fb.heard) : 'nothing clear came back') + '</div></div></div>';
  if (fb.morae && fb.morae.length) {
    var heardArr = (fb.parts || []).map(function (a) { return a.heard; });
    h += moraeRow(fb.morae, fb.status, false, null, heardArr);
  }
  if (fb.tips && fb.tips.length) h += '<ul class="tips">' + fb.tips.slice(0, 3).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
  if (fb.coach && fb.coach.next && fb.coach.next.length) h += nextBlock(fb.coach.next);
  if (window.KOE.playRow) h += window.KOE.playRow(phrase);
  return h + '</div>';
}
function nextBlock(steps) {
  return '<div class="next"><div class="coach-h">to the next level</div><ol>' + steps.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol></div>';
}
function micButton(label) {
  var cls = 'mic' + (ui.listening ? ' listening' : ui.recState === 'recording' ? ' rec' : '');
  var aria = ui.listening ? 'Listening' : ui.recState === 'recording' ? 'Recording, tap to stop' : label;
  return '<div class="micwrap"><button class="' + cls + '" data-a="mic" aria-label="' + aria + '"><span class="ring"></span>' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3.6a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3Z" fill="currentColor" stroke="none"/><path d="M6.6 11.4a5.4 5.4 0 0 0 10.8 0M12 17v3.6"/></svg></button>' +
    '<div class="mic-hint">' + esc(ui.listening ? 'listening… say it now' : ui.recState === 'recording' ? 'recording — tap to stop' : label) + '</div></div>';
}
function viewLesson() {
  var L = ui.L;
  if (!L) { ui.view = 'today'; return viewToday(); }
  var h = header();
  if (L.stage === 'intro') {
    h += '<div class="eyebrow">day ' + L.n + ' · ' + esc(L.day.scenario) + '</div>';
    h += '<h1 class="title">' + esc(L.day.title) + '</h1>';
    h += '<p class="lede">Koe plays the other person. You say every line out loud, one at a time. ' + L.day.phrases.length + ' phrases, then the conversation.</p>';
    h += '<div class="card"><div class="row between"><div><div class="serif" style="font-size:17px">' + esc(L.day.opener.jp) + '</div><div class="sub" style="font-size:13px;color:var(--ink-soft)">' + esc(L.day.opener.en) + '</div></div><button class="chip" data-a="say:' + esc(L.day.openerKana) + '">Hear it</button></div></div>';
    h += micBanner();
    h += '<div class="stack"><button class="btn primary wide" data-a="phrases">Start the phrases</button>' +
      '<button class="btn quiet wide" data-a="skip-talk">Straight to the conversation</button></div>';
    return h;
  }
  if (L.stage === 'phrase') {
    var p = curPhrase(L), total = L.day.phrases.length;
    h += dots(total, L.pi);
    h += '<div class="eyebrow" style="text-align:center">phrase ' + (L.pi + 1) + ' of ' + total + '</div>';
    h += '<div class="phrase">' + esc(p.jp) + '</div>';
    h += '<p class="meaning">' + esc(p.en) + '</p>';
    if (p.note) h += '<p class="note">' + esc(p.note) + '</p>';
    h += '<div class="spread" style="justify-content:center;margin:16px 0 0">' +
      '<button class="chip" data-a="say:' + esc(p.kana) + '">🔊 Hear it</button>' +
      '<button class="chip" data-a="slow:' + esc(p.kana) + '">🐢 Slower</button></div>';
    h += localLine(p);
    h += guideCard(p);
    h += micButton(S.extra.micMode === 'record' ? 'tap to record' : 'tap and say it');
    if (ui.micError) h += '<div class="banner" style="margin-top:14px"><span>🎙️</span><span>' + esc(micMessage(ui.micError)) + '</span></div>';
    h += selfCard(p);
    h += scoreCard(L.fb, p);
    h += '<div class="spread" style="margin-top:18px;justify-content:space-between">' +
      '<button class="btn quiet" data-a="skip">Skip</button>' +
      '<button class="btn primary" data-a="next">' + (L.pi >= total - 1 ? 'To the conversation' : 'Next phrase') + '</button></div>';
    return h;
  }
  return h + viewTalk(L);
}
function micMessage(code) {
  if (code === 'unsupported') return 'This browser has no speech recognition. Say the line with the audio, then mark it yourself.';
  if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'blocked') return 'The mic is blocked in this window. Tap again and allow it, then try once more.';
  if (code === 'no-speech') return 'I did not hear anything. Tap, then speak straight away — no pause.';
  if (code === 'timeout') return 'That timed out. Tap and start speaking straight away.';
  if (code === 'network') return 'The speech service could not be reached. Try once more, or mark it yourself.';
  if (code === 'denied') return 'Koe needs the mic once. Tap the mic and choose Allow.';
  return 'I could not catch that. Try once more, or mark it yourself.';
}

/* ---------------- mic glue ---------------- */
function startListening() {
  if (ui.drill) {
    var D = ui.drill;
    if (D.i >= D.list.length) return;
    var dp = K.PHRASES[D.list[D.i]].p;
    if (S.extra.micMode === 'record') { recordToggle(); return; }
    var dgo = function () {
      ui.listening = true; ui.micError = ''; render();
      K.Mic.listen(function (res) {
        ui.listening = false;
        if (!res.ok) {
          K.Mic.fails = (K.Mic.fails || 0) + 1; ui.micError = res.error;
          if (K.Mic.fails >= 2 && S.extra.micMode === 'auto') { S.extra.micMode = 'record'; K.saveExtra(); ui.micError = ''; toast('Koe scores your recording now'); }
          render(); return;
        }
        K.Mic.fails = 0;
        var sc = K.scorePhrase(dp, res.text);
        D.fb = (sc.kanji && sc.score < 45) ? { unscored: true, heard: sc.heard } : sc;
        if (!sc.kanji || sc.score >= 45) { K.noteAcc(sc.score); D.earned += K.coins(sc.verdict === 'clean' ? 2 : 1); }
        render();
      });
    };
    if (K.Mic.primed || !navigator.mediaDevices) { dgo(); return; }
    K.Mic.prime().then(function (ok) { if (!ok) { ui.micError = 'denied'; render(); return; } dgo(); });
    return;
  }
  if (!ui.L) return;
  var L = ui.L;
  var phrase = L.stage === 'talk' ? K.PHRASES[L.day.turns[Math.min(L.ti, L.day.turns.length - 1)].id].p : curPhrase(L);
  handleListen(phrase);
}
function recordToggle() {
  var landed = function (url) {
    ui.recState = url ? 'done' : ''; ui.recUrl = url || '';
    render();
    if (!url) return;
    var p = activePhrase();
    if (!p || !window.KOE.earsRun) return;
    window.KOE.earsRun(p, url, function (fb) { window.KOE.earsApply(fb); });
  };
  if (ui.recState === 'recording') { K.Rec.stop().then(landed); return; }
  ui.recState = 'recording'; ui.recUrl = ''; ui.mark = {}; ui.earsFail = ''; ui.earsBusy = false; render();
  var rp = activePhrase();
  var rms = Math.min(9000, 2500 + 400 * (rp ? phraseParts(rp).length : 5));
  K.Rec.start().then(function (ok) {
    if (!ok) { ui.recState = ''; ui.micError = 'denied'; render(); return; }
    setTimeout(function () {
      if (ui.recState !== 'recording') return;
      K.Rec.stop().then(landed);
    }, rms);
  });
}
function handleListen(phrase) {
  var L = ui.L;
  if (S.extra.micMode === 'record') { recordToggle(); return; }
  var go = function () {
    ui.listening = true; ui.micError = ''; render();
    K.Mic.listen(function (res) {
      ui.listening = false;
      if (!res.ok) {
        K.Mic.fails = (K.Mic.fails || 0) + 1;
        ui.micError = res.error;
        if (K.Mic.fails >= 2 && S.extra.micMode === 'auto') {
          S.extra.micMode = 'record'; K.saveExtra();
          ui.micError = '';
          toast('Koe scores your recording now');
        }
        render(); return;
      }
      K.Mic.fails = 0;
      var sc = K.scorePhrase(phrase, res.text);
      if (sc.kanji && sc.score < 45) { L.fb = { unscored: true, heard: sc.heard }; render(); return; }
      L.fb = sc;
      K.noteAcc(sc.score);
      L.earned += K.coins(sc.verdict === 'clean' ? 3 : 2);
      if (L.stage === 'talk') talkScored(sc);
      render();
    });
  };
  if (K.Mic.primed || !navigator.mediaDevices) { go(); return; }
  K.Mic.prime().then(function (ok) {
    if (!ok) { ui.micError = 'denied'; render(); return; }
    go();
  });
}

window.KOE.ui = ui;
window.KOE.render = function () { render(); };
window.KOE.startLesson = startLesson;

/* ---------------- render + events ---------------- */
function render() {
  var body;
  if (ui.view === 'lesson') body = viewLesson();
  else if (ui.view === 'practise') body = viewPractise();
  else if (ui.view === 'revise') body = viewRevise();
  else if (ui.view === 'progress') body = viewProgress();
  else if (ui.view === 'shop') body = viewShop();
  else if (ui.view === 'settings') body = viewSettings();
  else if (ui.view === 'live') body = viewLive();
  else body = viewToday();
  root.innerHTML = '<div class="app">' + body + '</div>' + tabs() + (ui.call ? viewCall() : '') + (ui.toast ? '<div class="toast">' + esc(ui.toast) + '</div>' : '');
  document.documentElement.setAttribute('data-theme', S.extra.theme || 'cream');
}

document.addEventListener('click', function (ev) {
  var el = ev.target.closest ? ev.target.closest('[data-a]') : null;
  if (!el) return;
  var a = el.getAttribute('data-a');
  var parts = a.split(':');
  var arg = parts.slice(1).join(':');
  ev.preventDefault();
  switch (parts[0]) {
    case 'tab': ui.view = arg; ui.L = null; ui.drill = null; ui.game = null; K.Voice.stop(); render(); break;
    case 'start': startLesson(Number(arg), false); break;
    case 'talk': startLesson(Number(arg), true); break;
    case 'phrases': ui.L.stage = 'phrase'; ui.L.pi = 0; ui.L.fb = null; render(); sayCurrent(); break;
    case 'say': K.Voice.say(arg, 0.85); break;
    case 'slow': K.Voice.say(arg, 0.6); break;
    case 'play':
      if (arg === 'rec') { if (ui.recUrl) { try { new Audio(ui.recUrl).play(); } catch (e) {} } }
      else if (arg.indexOf('model:') === 0) K.Voice.say(arg.slice(6), 0.85);
      break;
    case 'mic':
      if (arg === 'retry') { S.extra.micMode = 'auto'; K.Mic.fails = 0; K.saveExtra(); toast('Voice scoring back on'); }
      else startListening();
      break;
    case 'self':
      if (arg === 'save') selfSave();
      else if (arg === 'clean') selfMark(true);
      else selfMark(false);
      break;
    case 'part':
      var pi = Number(arg);
      ui.mark = ui.mark || {};
      if (ui.mark[pi] === undefined) ui.mark[pi] = true;
      else if (ui.mark[pi] === true) ui.mark[pi] = false;
      else delete ui.mark[pi];
      render(); break;
    case 'next': nextPhrase(); break;
    case 'skip': skipPhrase(); break;
    case 'skip-talk': seedTalk(); render(); break;
    case 'call': startCall(); break;
    case 'endcall': endCall(); break;
    case 'callmic': callMic(); break;
    case 'live': if (arg === '') { if (window.KOE.startLive) window.KOE.startLive(); } break;
    case 'settings': if (arg === '') { ui.view = 'settings'; ui.keyMsg = ''; render(); } break;
    case 'game': if (['flash', 'match', 'listen', 'gap'].indexOf(arg) >= 0) openGame(arg); break;
    case 'opt': answerOpt(Number(arg)); break;
    case 'tile': pickTile(Number(arg)); break;
    case 'flip': if (ui.game) { ui.game.flipped = !ui.game.flipped; render(); } break;
    case 'buy': buyItem(arg); break;
    case 'use': useItem(arg); break;
    case 'drill': if (arg === '') startDrill(); break;
    case 'shop': ui.view = 'shop'; render(); break;
    case 'back': ui.view = 'today'; render(); break;
    case 'reveal': ui.reveal = !ui.reveal; render(); break;
  }
});

function sayCurrent() {
  var L = ui.L; if (!L) return;
  var p = curPhrase(L);
  setTimeout(function () { K.Voice.say(p.kana, 0.82); }, 120);
}
function nextPhrase() {
  var L = ui.L;
  L.fb = null; ui.micError = ''; ui.recState = ''; ui.recUrl = ''; ui.mark = {};
  if (L.pi >= L.day.phrases.length - 1) { finishPhrases(); return; }
  L.pi += 1; render(); sayCurrent();
}
function skipPhrase() {
  var L = ui.L;
  L.fb = null; ui.micError = ''; ui.recState = ''; ui.recUrl = ''; ui.mark = {};
  if (L.pi >= L.day.phrases.length - 1) { finishPhrases(); return; }
  L.pi += 1; render(); sayCurrent();
}
function selfMark(clean) {
  var L = ui.L;
  var p = activePhrase();
  if (!p) return;
  K.srsUpdate(p.id, clean ? 'good' : 'again', K.dayNum(K.today()));
  if (clean) {
    var parts = phraseParts(p);
    L = L || {};
    L.fb = { self: true, score: 100, verdict: 'clean', status: parts.map(function () { return 'ok'; }), morae: parts, okCount: parts.length, total: parts.length, tips: ['Marked clean. Say it once more at speed to lock it in.'] };
    K.noteAcc(100);
    if (ui.call) { if (K.callScored) { K.callScored(ui.call, p, L.fb); return; } }
    if (L.earned != null) L.earned += K.coins(1);
  } else {
    if (!L) { render(); return; }
    L.fb = { self: true, score: null, verdict: 'missed', morae: phraseParts(p), status: null, tips: ['Not counted. The fix: hear Koe once more, say it back, then tap each beat as you listen.'] };
  }
  ui.mark = {};
  if (L && L.stage === 'talk') { talkScored(L.fb); return; }
  render();
}
function finishPhrases() {
  var L = ui.L;
  L.stage = 'talk';
  seedTalk();
  render();
}

/* views filled in by later parts */
function viewPractise() { return window.KOE.viewPractise ? window.KOE.viewPractise() : ''; }
function viewRevise() { return window.KOE.viewRevise ? window.KOE.viewRevise() : ''; }
function viewProgress() { return window.KOE.viewProgress ? window.KOE.viewProgress() : ''; }
function viewShop() { return window.KOE.viewShop ? window.KOE.viewShop() : ''; }
function viewTalk(L) { return window.KOE.viewTalk ? window.KOE.viewTalk(L) : ''; }
function viewCall() { return window.KOE.viewCall ? window.KOE.viewCall() : ''; }
function viewLive() { return window.KOE.viewLive ? window.KOE.viewLive() : ''; }
function viewSettings() { return window.KOE.viewSettings ? window.KOE.viewSettings() : ''; }
function startCall() { if (window.KOE.startCall) window.KOE.startCall(); }
function endCall() { if (window.KOE.endCall) window.KOE.endCall(); }
function callMic() { if (window.KOE.callMic) window.KOE.callMic(); }
function talkScored(fb) { if (window.KOE.talkScored) window.KOE.talkScored(fb); }
function openGame(n) { if (window.KOE.openGame) window.KOE.openGame(n); }
function answerOpt(i) { if (window.KOE.answerOpt) window.KOE.answerOpt(i); }
function pickTile(i) { if (window.KOE.pickTile) window.KOE.pickTile(i); }
function buyItem(id) { if (window.KOE.buyItem) window.KOE.buyItem(id); }
function useItem(id) { if (window.KOE.useItem) window.KOE.useItem(id); }
function startDrill() { if (window.KOE.startDrill) window.KOE.startDrill(); }

window.KOE.render = render;
window.KOE.esc = esc;
window.KOE.toast = toast;
window.KOE.micBanner = micBanner;
window.KOE.header = header;
window.KOE.micButton = micButton;
window.KOE.scoreCard = scoreCard;
window.KOE.scorePhrase = K.scorePhrase;
window.KOE.phraseParts = K.phraseParts;
window.KOE.accentGuide = K.accentGuide;
window.KOE.guideCard = guideCard;
window.KOE.localLine = localLine;
window.KOE.selfCard = selfCard;
window.KOE.selfSave = selfSave;
window.KOE.markCard = markCard;
window.KOE.dots = dots;
window.KOE.handleListen = handleListen;
window.KOE.ui = ui;
window.KOE.micMessage = micMessage;
})();
/* Koe — Part 3: conversation, call screen. */
(function () {
'use strict';
var K = window.KOE, S = K.state, ui = K.ui;
var esc = K.esc;

var OK = [{ jp: 'はい、どうぞ。', en: 'Yes, here you go.' }, { jp: 'かしこまりました。', en: 'Certainly.' }, { jp: 'ああ、いいですね。', en: 'Ah, that is good.' }, { jp: 'はい、わかりました。', en: 'Yes, understood.' }, { jp: 'どうも。', en: 'Thanks.' }, { jp: 'ええ、だいじょうぶですよ。', en: 'Yes, that is fine.' }];
var AGAIN = [{ jp: 'すみません、もういちどおねがいします。', en: 'Sorry, one more time please.' }, { jp: 'え？もういちどいってください。', en: 'Hm? Say that again.' }, { jp: 'ゆっくりおねがいします。', en: 'Slowly, please.' }];

function bubble(m) {
  if (m.who === 'tutor') {
    return '<div class="bub tutor"><span class="tag">Koe</span><span class="jp">' + esc(m.jp) + '</span>' + (m.en ? '<span class="en">' + esc(m.en) + '</span>' : '') + '</div>';
  }
  var cls = 'bub you' + (m.verdict && m.verdict !== 'clean' && m.verdict !== 'close' ? ' bad' : '');
  var tail = m.score != null ? ' · ' + m.score + '%' : m.self ? ' · marked' : '';
  return '<div class="' + cls + '"><span class="tag">you' + tail + '</span><span class="jp">' + esc(m.jp) + '</span></div>';
}

/* ---------------- lesson conversation ---------------- */
function viewTalk(L) {
  if (L.stage === 'done') return viewDone(L);
  var turn = L.day.turns[Math.min(L.ti, L.day.turns.length - 1)];
  var phrase = K.PHRASES[turn.id].p;
  var h = '';
  h += '<div class="eyebrow">day ' + L.n + ' · conversation · ' + (L.ti + 1) + ' of ' + L.day.turns.length + '</div>';
  h += '<div class="card"><div class="chat">' + L.chat.map(bubble).join('') + '</div></div>';
  h += '<div class="card tight">';
  h += '<div class="row between"><div><div class="serif" style="font-size:16px">' + esc(turn.cue) + '</div><div class="sub" style="font-size:12px;color:var(--ink-soft)">' + esc(turn.cueEn) + '</div></div><button class="chip" data-a="say:' + esc(turn.cueKana) + '">▶</button></div>';
  h += '<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">';
  h += '<div class="row between"><div><div class="serif" style="font-size:19px">' + esc(phrase.jp) + '</div><div class="sub" style="font-size:13px;color:var(--ink-soft)">' + esc(phrase.en) + '</div></div><button class="chip" data-a="say:' + esc(phrase.kana) + '">🔊</button></div>';
  h += '</div></div>';
  h += K.localLine(phrase);
  h += K.guideCard(phrase);
  h += K.micButton(S.extra.micMode === 'record' ? 'tap to record' : 'tap and say it');
  if (ui.micError) h += '<div class="banner" style="margin-top:12px"><span>🎙️</span><span>' + esc(K.micMessage(ui.micError)) + '</span></div>';
  h += K.selfCard(phrase);
  h += K.scoreCard(L.fb, phrase);
  h += '<div class="spread" style="margin-top:16px;justify-content:space-between"><button class="btn quiet" data-a="skip">Skip this line</button><button class="btn quiet" data-a="talk:' + L.n + '">Restart</button></div>';
  return h;
}

function viewDone(L) {
  var acc = S.extra.acc.slice(-L.day.phrases.length);
  var avg = acc.length ? Math.round(acc.reduce(function (a, b) { return a + b; }, 0) / acc.length) : null;
  var h = '';
  h += '<div class="eyebrow">day ' + L.n + ' of ' + K.TOTAL + '</div>';
  h += '<h1 class="title">Day ' + L.n + ' done</h1>';
  h += '<p class="lede">' + (S.prog.streak || 1) + ' day' + ((S.prog.streak || 1) > 1 ? 's' : '') + ' in a row. ' + L.day.phrases.length + ' phrases are in the deck — they come back tomorrow for a few seconds, then further apart each time.</p>';
  h += '<div class="stat"><div class="box"><div class="n">' + (S.prog.streak || 0) + '</div><div class="l">streak</div></div>' +
    '<div class="box"><div class="n">' + (avg == null ? '—' : avg + '%') + '</div><div class="l">accuracy</div></div>' +
    '<div class="box"><div class="n">+' + L.earned + '</div><div class="l">coins</div></div></div>';
  h += '<div class="stack">';
  h += '<button class="btn primary wide" data-a="call">Call Koe — keep talking</button>';
  h += '<button class="btn wide" data-a="tab:today">Back to today</button>';
  h += '<button class="btn quiet wide" data-a="tab:practise">Play a game</button>';
  h += '</div>';
  return h;
}

function complete(L) {
  if (L.marked) return;
  L.marked = true;
  K.markDay(L.n);
  L.earned += K.coins(10);
  K.saveExtra();
  K.render();
}

function talkScored(fb) {
  var L = ui.L;
  if (!L || L.stage !== 'talk') return;
  var turn = L.day.turns[Math.min(L.ti, L.day.turns.length - 1)];
  var phrase = K.PHRASES[turn.id].p;
  var clean = fb.score != null ? fb.score >= 65 : (fb.self ? fb.self === 'clean' : true);
  L.fb = fb;
  L.chat.push({ who: 'you', jp: phrase.jp, score: fb.score, self: !!fb.self, verdict: fb.verdict });
  K.srsUpdate(phrase.id, clean ? 'good' : 'again', K.dayNum(K.today()));
  if (!clean) {
    L.chat.push({ who: 'tutor', jp: AGAIN[L.ti % AGAIN.length].jp, en: AGAIN[L.ti % AGAIN.length].en });
    setTimeout(function () { K.Voice.say(AGAIN[L.ti % AGAIN.length].jp, 0.8); }, 420);
    K.render();
    return;
  }
  L.earned += K.coins(3);
  L.chat.push({ who: 'tutor', jp: OK[L.ti % OK.length].jp, en: OK[L.ti % OK.length].en });
  L.ti += 1;
  if (L.ti >= L.day.turns.length) {
    L.stage = 'done';
    K.render();
    setTimeout(function () { K.Voice.say(OK[0].jp, 0.85); complete(L); }, 500);
    return;
  }
  K.render();
  setTimeout(function () { K.Voice.say(L.day.turns[L.ti].cueKana, 0.8); }, 550);
}

/* ---------------- call screen ---------------- */
var callTimer = null;
function startCall() {
  var n = K.nextDay();
  var d = K.dayData(n);
  ui.call = { n: n, day: d, chat: [], ti: 0, listening: false, secs: 0, live: true, done: false };
  ui.view = 'today';
  ui.L = ui.L || null;
  K.Voice.stop();
  K.render();
  setTimeout(function () {
    K.Voice.sayMany([{ text: d.openerKana, rate: .78 }, { text: d.turns[0].cueKana, rate: .78 }], function () {});
    if (ui.call) ui.call.chat.push({ who: 'tutor', jp: d.opener.jp, en: d.opener.en });
    K.render();
  }, 300);
  if (callTimer) clearInterval(callTimer);
  callTimer = setInterval(function () {
    if (!ui.call || !ui.call.live) { clearInterval(callTimer); callTimer = null; return; }
    ui.call.secs += 1;
    var el = document.getElementById('calltime');
    if (el) el.textContent = fmt(ui.call.secs);
  }, 1000);
}
function fmt(s) { return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); }
function endCall() {
  if (callTimer) { clearInterval(callTimer); callTimer = null; }
  K.Voice.stop();
  ui.call = null;
  K.render();
}
function callMic() {
  var C = ui.call;
  if (!C || C.done) return;
  var turn = C.day.turns[Math.min(C.ti, C.day.turns.length - 1)];
  var phrase = K.PHRASES[turn.id].p;
  if (S.extra.micMode === 'record') {
    var landed = function (u) {
      ui.recState = u ? 'done' : ''; ui.recUrl = u || ''; K.render();
      if (!u || !window.KOE.earsRun) return;
      window.KOE.earsRun(phrase, u, function (fb) { window.KOE.earsApply(fb); });
    };
    if (ui.recState === 'recording') { K.Rec.stop().then(landed); return; }
    ui.recState = 'recording'; ui.earsFail = ''; ui.earsBusy = false; K.render();
    var rms = Math.min(9000, 2500 + 400 * K.phraseParts(phrase).length);
    K.Rec.start().then(function (ok) {
      if (!ok) { ui.recState = ''; K.render(); return; }
      setTimeout(function () { if (ui.recState === 'recording') K.Rec.stop().then(landed); }, rms);
    });
    return;
  }
  var go = function () {
    C.listening = true; K.render();
    K.Mic.listen(function (res) {
      C.listening = false;
      if (!res.ok) {
        K.Mic.fails = (K.Mic.fails || 0) + 1;
        if (K.Mic.fails >= 2 && S.extra.micMode === 'auto') { S.extra.micMode = 'record'; K.saveExtra(); K.toast('Koe scores your recording now'); }
        else K.toast('Did not catch that — try once more');
        K.render(); return;
      }
      K.Mic.fails = 0;
      var sc = K.scorePhrase(phrase, res.text);
      if (sc.kanji && sc.score < 45) { C.chat.push({ who: 'you', jp: phrase.jp, score: null }); C.chat.push({ who: 'tutor', jp: 'はい、けっこうです。', en: 'OK, that is fine.' }); C.ti += 1; K.render(); return; }
      K.noteAcc(sc.score);
      callScored(C, phrase, sc);
    });
  };
  if (K.Mic.primed || !navigator.mediaDevices) { go(); return; }
  K.Mic.prime().then(function (ok) { if (!ok) { K.toast('Mic blocked'); K.render(); return; } go(); });
}
function callScored(C, phrase, sc) {
  var clean = sc.score >= 65;
  C.coach = sc;
  C.chat.push({ who: 'you', jp: phrase.jp, score: sc.score, verdict: sc.verdict });
  K.srsUpdate(phrase.id, clean ? 'good' : 'again', K.dayNum(K.today()));
  if (clean) C.ti += 1;
  if (!clean) {
    C.chat.push({ who: 'tutor', jp: AGAIN[0].jp, en: 'Sorry, once more?' });
    setTimeout(function () { K.Voice.say(AGAIN[0].jp, 0.8); }, 350);
  } else if (C.ti >= C.day.turns.length) {
    C.done = true;
    C.chat.push({ who: 'tutor', jp: 'ありがとうございました。またね。', en: 'Thank you. See you.' });
    K.coins(8); K.saveExtra();
    setTimeout(function () { K.Voice.say('ありがとうございました。またね。', 0.8); }, 350);
  } else {
    C.chat.push({ who: 'tutor', jp: OK[C.ti % OK.length].jp, en: OK[C.ti % OK.length].en });
    setTimeout(function () { K.Voice.say(C.day.turns[C.ti].cueKana, 0.78); }, 500);
  }
  K.render();
}
function viewCall() {
  var C = ui.call;
  if (!C) return '';
  var turn = C.day.turns[Math.min(C.ti, C.day.turns.length - 1)];
  var phrase = K.PHRASES[turn.id].p;
  var speaking = typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking;
  var h = '<div class="call">';
  h += '<div class="who"><div class="avatar">声</div><div class="name">Koe</div><div class="state" id="callstate">' + (C.done ? 'call finished' : 'on a call · <span id="calltime">' + fmt(C.secs) + '</span>') + '</div></div>';
  h += '<div class="wave' + (speaking || C.listening ? ' on' : '') + '">' + [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return '<i style="animation-delay:' + (i * 90) + 'ms"></i>'; }).join('') + '</div>';
  h += '<div class="cap">' + C.chat.map(function (m) {
    if (m.who === 'tutor') return '<div class="bub tutor"><span class="jp">' + esc(m.jp) + '</span><span class="en">' + esc(m.en || '') + '</span></div>';
    return '<div class="bub you"><span class="jp">' + esc(m.jp) + '</span>' + (m.score != null ? '<span class="en">' + m.score + '%</span>' : '') + '</div>';
  }).join('') + '</div>';
  if (C.done) {
    h += '<div class="hint">That was the whole scene. Coins added.</div>';
    h += '<div class="ctrl"><button class="hang" data-a="endcall" aria-label="End call">✕</button></div>';
    return h + '</div>';
  }
  h += '<div class="hint">Your line: <b style="opacity:.95">' + esc(phrase.jp) + '</b> — ' + esc(phrase.en) + '</div>';
  h += K.localLine(phrase);
  if (C.coach && C.coach.score != null) {
    h += '<div class="coach small"><div class="row between"><span class="coach-k" style="padding-top:2px">last line</span><b style="font-size:16px;color:var(--ink)">' + C.coach.score + '%</b></div>' +
      ((C.coach.fixes && C.coach.fixes[0]) || (C.coach.coach && C.coach.coach.fixes && C.coach.coach.fixes[0]) ? '<div class="coach-row"><span>' + esc((C.coach.fixes && C.coach.fixes[0]) || C.coach.coach.fixes[0]) + '</span></div>' : '') +
      ((C.coach.next && C.coach.next[0]) || (C.coach.coach && C.coach.coach.next && C.coach.coach.next[0]) ? '<div class="coach-row"><span class="coach-k" style="padding-top:2px">next</span><span>' + esc((C.coach.next && C.coach.next[0]) || C.coach.coach.next[0]) + '</span></div>' : '') + '</div>';
  }
  h += K.selfCard(phrase);
  h += '<div class="ctrl"><button class="callmic' + (C.listening ? ' listening' : '') + '" data-a="callmic" aria-label="Talk"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3.6a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3Z" fill="currentColor" stroke="none"/><path d="M6.6 11.4a5.4 5.4 0 0 0 10.8 0M12 17v3.6"/></svg></button>' +
    '<button class="hang" data-a="endcall" aria-label="End call">✕</button></div>';
  h += '<div class="hint">Scripted call — Koe follows today\'s scene. Tap the mic and answer out loud.</div>';
  return h + '</div>';
}

K.viewTalk = viewTalk;
K.talkScored = talkScored;
K.callScored = callScored;
K.startCall = startCall;
K.endCall = endCall;
K.callMic = callMic;
K.viewCall = viewCall;
})();
/* Koe — Part 4: practise games, revise, progress, shop, init. */
(function () {
'use strict';
var K = window.KOE, S = K.state, ui = K.ui;
var esc = K.esc;
function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function pool() {
  var met = K.metPhrases();
  var d = K.dayData(K.nextDay());
  var ids = {};
  met.forEach(function (p) { ids[p.id] = 1; });
  d.phrases.forEach(function (p) { ids[p.id] = 1; });
  var out = Object.keys(ids).map(function (id) { return K.PHRASES[id].p; });
  return out.length >= 5 ? out : K.allPhrases().slice(0, 12);
}
function listenFor(phrase, onDone) {
  var go = function () {
    K.Mic.listen(function (res) {
      if (!res.ok) {
        K.Mic.fails = (K.Mic.fails || 0) + 1;
        if (K.Mic.fails >= 2 && S.extra.micMode === 'auto') { S.extra.micMode = 'record'; K.saveExtra(); }
        onDone(null, res.error);
        return;
      }
      K.Mic.fails = 0;
      onDone(K.scorePhrase(phrase, res.text), null);
    });
  };
  if (K.Mic.primed || !navigator.mediaDevices) { go(); return; }
  K.Mic.prime().then(function (ok) { if (!ok) onDone(null, 'denied'); else go(); });
}

/* ---------------- practise ---------------- */
function viewPractise() {
  if (ui.game) return viewGame();
  var h = K.header();
  h += '<div class="eyebrow">practise</div><h1 class="title">Five minutes of games</h1>';
  h += '<p class="lede">Everything here uses phrases you have already met. Coins for finishing, and you can spend them in the shop.</p>';
  h += '<div class="row between" style="margin:0 0 14px"><span class="pill gold">🪙 ' + (S.extra.coins || 0) + ' coins</span><button class="chip" data-a="shop">Shop</button></div>';
  var games = [
    ['flash', 'Flashcards', 'Every phrase you have met, with audio'],
    ['match', 'Match five', 'Pair the Japanese with the English'],
    ['listen', 'Listen and choose', 'Hear it once, pick the right line'],
    ['gap', 'Fill the gap', 'One word missing from the phrase']
  ];
  h += games.map(function (g) {
    return '<div class="card tight"><div class="row between"><div><div class="serif" style="font-size:17px">' + g[1] + '</div><div style="font-size:13px;color:var(--ink-soft)">' + g[2] + '</div></div><button class="chip" data-a="game:' + g[0] + '">Play</button></div></div>';
  }).join('');
  var p = K.piles();
  h += '<p class="note">' + p.remembered.length + ' remembered · ' + p.shaky.length + ' shaky · ' + p.learn.length + ' still to learn. The tutor is where you actually talk.</p>';
  return h;
}

function openGame(name) {
  var ps = pool();
  if (name === 'flash') ui.game = { name: 'flash', pool: shuffle(ps), i: 0, flipped: false };
  else if (name === 'match') {
    var five = shuffle(ps).slice(0, 5);
    var tiles = [];
    five.forEach(function (p, i) { tiles.push({ p: p, side: 'jp', key: i }); tiles.push({ p: p, side: 'en', key: i }); });
    ui.game = { name: 'match', tiles: shuffle(tiles), picked: [], solved: [], wrong: false, done: false, five: five };
  } else if (name === 'listen') {
    var q = shuffle(ps)[0];
    var opts = shuffle([q].concat(shuffle(ps.filter(function (x) { return x.id !== q.id; })).slice(0, 3)));
    ui.game = { name: 'listen', q: q, opts: opts, answered: null, right: 0, rounds: 0, done: false };
    setTimeout(function () { K.Voice.say(q.kana, .85); }, 250);
  } else if (name === 'gap') {
    var q2 = shuffle(ps.filter(function (p) { return p.jp.split(' ').length > 1; }))[0] || shuffle(ps)[0];
    var words = q2.jp.split(' ');
    var bi = Math.max(0, Math.floor(words.length / 2));
    var blank = words[bi];
    var opts2 = shuffle([blank].concat(shuffle(ps).map(function (p) { return p.jp.split(' ')[0]; }).filter(function (w) { return w !== blank; }).slice(0, 3)));
    ui.game = { name: 'gap', q: q2, words: words, bi: bi, blank: blank, opts: opts2, answered: null, right: 0, rounds: 0, done: false };
    setTimeout(function () { K.Voice.say(q2.kana, .85); }, 250);
  }
  K.render();
}
function viewGame() {
  var g = ui.game;
  var h = K.header();
  h += '<div class="row between" style="margin:0 0 12px"><button class="btn ghost" data-a="game:back">← Back</button><span class="pill gold">🪙 ' + (S.extra.coins || 0) + '</span></div>';
  if (g.name === 'flash') {
    var p = g.pool[g.i];
    h += '<div class="eyebrow">flashcards · ' + (g.i + 1) + ' of ' + g.pool.length + '</div>';
    h += '<div class="flash" data-a="flip"><div class="face">' + (g.flipped
      ? '<div><div class="phrase small">' + esc(p.en) + '</div><div class="note">' + esc(p.jp) + '</div></div>'
      : '<div><div class="phrase small">' + esc(p.jp) + '</div><div class="note">tap to see the meaning</div></div>') + '</div></div>';
    h += '<div class="spread" style="justify-content:center;margin-top:14px"><button class="chip" data-a="say:' + esc(p.kana) + '">🔊 Hear it</button><button class="chip" data-a="slow:' + esc(p.kana) + '">🐢 Slower</button></div>';
    h += '<div class="spread" style="justify-content:space-between;margin-top:18px"><button class="btn quiet" data-a="game:prev">← Back</button><button class="btn primary" data-a="game:next">Next →</button></div>';
    return h;
  }
  if (g.name === 'match') {
    h += '<div class="eyebrow">match five · ' + g.solved.length + ' of 5 pairs</div>';
    h += '<div class="tiles">' + g.tiles.map(function (t, i) {
      var gone = g.solved.indexOf(t.key) >= 0;
      var pick = g.picked.indexOf(i) >= 0;
      return '<button class="tile' + (gone ? ' gone' : '') + (pick ? ' pick' : '') + '" data-a="tile:' + i + '"><span class="' + (t.side === 'jp' ? 'jp' : '') + '">' + esc(t.side === 'jp' ? t.p.jp : t.p.en) + '</span></button>';
    }).join('') + '</div>';
    if (g.done) h += '<div class="card tight" style="margin-top:16px"><div class="row between"><span class="pill">all five paired</span><button class="chip" data-a="game:match">Again</button></div></div>';
    return h;
  }
  if (g.name === 'listen' || g.name === 'gap') {
    var q = g.q;
    h += '<div class="eyebrow">' + (g.name === 'listen' ? 'listen and choose' : 'fill the gap') + ' · ' + g.right + ' right of ' + g.rounds + '</div>';
    if (g.name === 'listen') {
      h += '<div class="card"><div class="phrase small">' + (g.answered == null ? '🎧' : esc(q.jp)) + '</div><p class="meaning">' + (g.answered == null ? 'what did you hear?' : esc(q.en)) + '</p>' +
        '<div class="spread" style="justify-content:center;margin-top:6px"><button class="chip" data-a="say:' + esc(q.kana) + '">🔊 Again</button><button class="chip" data-a="slow:' + esc(q.kana) + '">🐢 Slower</button></div></div>';
    } else {
      var shown = g.words.map(function (w, i) { return i === g.bi ? '<span style="border-bottom:2px solid var(--green);padding:0 14px">?</span>' : esc(w); }).join(' ');
      h += '<div class="card"><div class="phrase small">' + shown + '</div><p class="meaning">' + esc(q.en) + '</p>' +
        '<div class="spread" style="justify-content:center;margin-top:6px"><button class="chip" data-a="say:' + esc(q.kana) + '">🔊 Hear it</button></div></div>';
    }
    h += '<div class="opts">' + g.opts.map(function (o, i) {
      var cls = 'opt';
      if (g.answered != null) {
        if (o.id === q.id || o === g.blank) cls += ' right';
        else if (i === g.answered) cls += ' wrong';
      }
      return '<button class="' + cls + '" data-a="opt:' + i + '">' + esc(g.name === 'listen' ? o.en : o) + '</button>';
    }).join('') + '</div>';
    if (g.answered != null) {
      h += '<div class="card tight" style="margin-top:14px"><div class="row between"><span class="pill">' + (g.lastRight ? 'right' : 'not this time') + '</span><button class="chip" data-a="game:nextround">Next →</button></div>' +
        '<div style="margin-top:8px;font-size:13px;color:var(--ink-soft)">' + esc(q.jp) + ' — ' + esc(q.en) + '</div></div>';
    }
    return h;
  }
  return h;
}
function answerOpt(i) {
  var g = ui.game;
  if (!g || g.answered != null) return;
  g.answered = i; g.rounds += 1;
  var right;
  if (g.name === 'listen') { right = g.opts[i].id === g.q.id; if (right) K.Voice.say(g.q.kana, .85); }
  else { right = g.opts[i] === g.blank; }
  g.lastRight = right;
  if (right) { g.right += 1; K.coins(1); }
  if (g.rounds >= 5 && g.name === 'listen') { K.coins(4); g.done = true; }
  K.render();
}
function pickTile(i) {
  var g = ui.game;
  if (!g || g.name !== 'match') return;
  if (g.solved.indexOf(g.tiles[i].key) >= 0) return;
  if (g.picked.indexOf(i) >= 0) { g.picked = g.picked.filter(function (x) { return x !== i; }); K.render(); return; }
  g.picked.push(i);
  if (g.picked.length === 2) {
    var a = g.tiles[g.picked[0]], b = g.tiles[g.picked[1]];
    if (a.key === b.key && a.side !== b.side) {
      g.solved.push(a.key); g.picked = []; K.Voice.say(a.p.kana, .85);
      if (g.solved.length === 5) { g.done = true; K.coins(5); }
    } else {
      K.render();
      setTimeout(function () { if (ui.game === g) { g.picked = []; K.render(); } }, 620);
      return;
    }
  }
  K.render();
}

/* ---------------- revise ---------------- */
function viewRevise() {
  var p = K.piles(), due = K.dueList();
  var h = K.header();
  h += '<div class="eyebrow">revision</div><h1 class="title">What stuck, what slipped</h1>';
  h += '<p class="lede">Every phrase you have met is in one of three piles. Shaky ones come back sooner each time you miss them.</p>';
  h += '<div class="stat"><div class="box"><div class="n">' + p.remembered.length + '</div><div class="l">remembered</div></div>' +
    '<div class="box"><div class="n">' + p.shaky.length + '</div><div class="l">shaky</div></div>' +
    '<div class="box"><div class="n">' + p.learn.length + '</div><div class="l">to learn</div></div></div>';
  if (ui.drill) { h += viewDrill(); return h; }
  if (due.length) h += '<button class="btn primary wide" data-a="drill" style="margin-bottom:14px">Drill ' + due.length + ' due phrase' + (due.length > 1 ? 's' : '') + '</button>';
  else if (p.shaky.length) h += '<button class="btn primary wide" data-a="drill" style="margin-bottom:14px">Drill ' + p.shaky.length + ' shaky phrase' + (p.shaky.length > 1 ? 's' : '') + '</button>';
  else h += '<div class="empty">Nothing due right now. Do today\'s lesson and they will start coming back.</div>';
  if (p.shaky.length) {
    h += '<div class="eyebrow">shaky</div><div class="card tight"><ul class="plist">' + p.shaky.slice(0, 12).map(function (id) {
      var p2 = K.PHRASES[id].p;
      return '<li><span class="jp">' + esc(p2.jp) + '</span><span class="en">' + esc(p2.en) + '</span></li>';
    }).join('') + '</ul></div>';
  }
  if (p.remembered.length) {
    h += '<div class="eyebrow">remembered</div><div class="card tight"><ul class="plist">' + p.remembered.slice(0, 12).map(function (id) {
      var p3 = K.PHRASES[id].p;
      return '<li><span class="jp">' + esc(p3.jp) + '</span><span class="en">' + esc(p3.en) + '</span></li>';
    }).join('') + '</ul></div>';
  }
  return h;
}
function startDrill() {
  var list = K.dueList();
  if (!list.length) list = K.piles().shaky.slice(0, 8);
  if (!list.length) return;
  ui.drill = { list: list.slice(0, 10), i: 0, fb: null, earned: 0 };
  K.render();
}
function viewDrill() {
  var D = ui.drill;
  if (D.i >= D.list.length) {
    var h = '<div class="card"><div class="serif" style="font-size:20px">Drill done</div><p class="note" style="text-align:left">' + D.list.length + ' phrases back in the deck, scheduled further out. +' + D.earned + ' coins.</p>' +
      '<button class="btn primary wide" data-a="drill:end" style="margin-top:10px">Done</button></div>';
    return h;
  }
  var p = K.PHRASES[D.list[D.i]].p;
  var h2 = '<div class="card"><div class="eyebrow" style="margin-top:0">drill · ' + (D.i + 1) + ' of ' + D.list.length + '</div>';
  h2 += '<div class="phrase small" style="margin-top:6px">' + esc(p.jp) + '</div><p class="meaning">' + esc(p.en) + '</p>';
  h2 += '<div class="spread" style="justify-content:center;margin-top:8px"><button class="chip" data-a="say:' + esc(p.kana) + '">🔊 Hear it</button><button class="chip" data-a="slow:' + esc(p.kana) + '">🐢 Slower</button></div>';
  h2 += K.localLine(p);
  h2 += K.guideCard(p);
  h2 += K.micButton(S.extra.micMode === 'record' ? 'tap to record' : 'tap and say it');
  h2 += K.selfCard(p);
  h2 += K.scoreCard(D.fb, p);
  h2 += '<div class="spread" style="justify-content:space-between;margin-top:14px"><button class="btn quiet" data-a="drill:no">Not yet</button><button class="btn primary" data-a="drill:next">Next</button></div>';
  return h2 + '</div>';
}

/* ---------------- progress ---------------- */
function viewProgress() {
  var p = K.piles(), done = Object.keys(S.prog.done).length;
  var acc = S.extra.acc || [];
  var avg = acc.length ? Math.round(acc.reduce(function (a, b) { return a + b; }, 0) / acc.length) : null;
  var h = K.header();
  h += '<div class="eyebrow">progress</div><h1 class="title">You, so far</h1>';
  h += '<div class="stat"><div class="box"><div class="n">' + (S.prog.streak || 0) + '</div><div class="l">day streak</div></div>' +
    '<div class="box"><div class="n">' + done + '</div><div class="l">days done</div></div>' +
    '<div class="box"><div class="n">' + p.remembered.length + '</div><div class="l">remembered</div></div></div>';
  h += '<div class="card tight"><div class="row between"><span>Plan started</span><b>' + esc(K.shortDate(S.prog.start || K.today())) + '</b></div>' +
    '<div class="row between" style="margin-top:8px"><span>Deadline</span><b>30 Jan · ' + K.daysToDeadline() + ' days</b></div>' +
    '<div class="row between" style="margin-top:8px"><span>Phrases met</span><b>' + K.metPhrases().length + ' of ' + K.allPhrases().length + '</b></div>' +
    '<div class="row between" style="margin-top:8px"><span>Average accuracy</span><b>' + (avg == null ? '—' : avg + '%') + '</b></div>' +
    '<div class="row between" style="margin-top:8px"><span>Scored attempts</span><b>' + acc.length + '</b></div>' +
    '<div class="row between" style="margin-top:8px"><span>Coins</span><b>🪙 ' + (S.extra.coins || 0) + '</b></div></div>';
  if (avg != null) h += '<div class="bar" style="margin:0 0 16px"><i style="width:' + Math.min(100, avg) + '%"></i></div>';
  h += '<div class="eyebrow">the 35 days</div><div class="grid35">' + K.DAYS.map(function (d) {
    var cls = 'd35' + (K.isDone(d.n) ? ' done' : (d.n === K.nextDay() ? ' today' : ''));
    return '<div class="' + cls + '">' + d.n + '</div>';
  }).join('') + '</div>';
  h += '<div class="eyebrow">device</div><div class="card tight">';
  h += '<div class="row between"><span style="font-size:14px">Live tutor key</span><button class="chip" data-a="settings">' + (window.KOE.getKey && window.KOE.getKey() ? 'set ✓' : 'add') + '</button></div>';
  h += '<div class="row between" style="margin-top:10px"><span style="font-size:14px">Voice scoring</span><b style="font-size:14px">' + (S.extra.micMode === 'record' ? 'Koe scores it' : K.Mic.supported ? 'on' : 'unavailable') + '</b></div>';
  if (S.extra.micMode === 'record') h += '<button class="btn wide" style="margin-top:10px" data-a="mic:retry">Try voice scoring again</button>';
  h += '<div style="font-size:12px;color:var(--ink-soft);margin-top:10px;line-height:1.45">Progress stays on this device. iPhone Safari has a known bug with speech scoring, so Koe records you and scores the recording herself — nothing is uploaded and you never mark your own voice.</div>';
  h += '</div>';
  h += '<div class="spread" style="margin-top:6px"><button class="btn wide" data-a="shop">Shop · 🪙 ' + (S.extra.coins || 0) + '</button></div>';
  return h;
}

/* ---------------- shop ---------------- */
var ITEMS = [
  { id: 'theme:matcha', name: 'Matcha skin', sub: 'soft green paper', price: 40, kind: 'theme', v: 'matcha', sw: '#eef1e6' },
  { id: 'theme:sakura', name: 'Sakura skin', sub: 'warm pink paper', price: 40, kind: 'theme', v: 'sakura', sw: '#f8eeea' },
  { id: 'theme:ink', name: 'Night ink skin', sub: 'dark, for bedtime drills', price: 60, kind: 'theme', v: 'ink', sw: '#22262b' },
  { id: 'voice:bright', name: "Koe's bright voice", sub: 'a touch higher', price: 30, kind: 'voice', v: 1.15, sw: '#f0e7d6' },
  { id: 'voice:low', name: "Koe's low voice", sub: 'slower and warmer', price: 30, kind: 'voice', v: 0.85, sw: '#e7ddd0' }
];
function viewShop() {
  var h = K.header();
  h += '<div class="row between" style="margin:0 0 6px"><button class="btn ghost" data-a="back">← Back</button><span class="pill gold">🪙 ' + (S.extra.coins || 0) + ' coins</span></div>';
  h += '<div class="eyebrow">shop</div><h1 class="title">Spend your coins</h1>';
  h += '<p class="lede">Everything is cosmetic and everything is free — coins come from lessons, games and drills. No money, ever.</p>';
  h += '<div class="card">' + ITEMS.map(function (it) {
    var owned = (S.extra.owned || []).indexOf(it.id) >= 0;
    var on = it.kind === 'theme' ? S.extra.theme === it.v : (S.extra.voice === it.v);
    var btn = owned ? (on ? '<span class="pill">on</span>' : '<button class="chip" data-a="use:' + it.id + '">Use</button>')
      : '<button class="chip" data-a="buy:' + it.id + '">🪙 ' + it.price + '</button>';
    return '<div class="item"><div class="row" style="gap:12px"><span class="swatch" style="background:' + it.sw + '"></span><div><div class="nm">' + esc(it.name) + '</div><div class="sub">' + esc(it.sub) + '</div></div></div>' + btn + '</div>';
  }).join('') + '</div>';
  h += '<p class="note">Coins: +2 a phrase, +3 a line in the conversation, +10 for finishing a day, +1 to +5 in games and drills.</p>';
  return h;
}
function buyItem(id) {
  var it = ITEMS.filter(function (x) { return x.id === id; })[0];
  if (!it) return;
  if ((S.extra.owned || []).indexOf(id) >= 0) { useItem(id); return; }
  if ((S.extra.coins || 0) < it.price) { K.toast('Not enough coins yet'); return; }
  K.coins(-it.price);
  S.extra.owned = (S.extra.owned || []).concat([id]);
  K.saveExtra();
  useItem(id);
  K.toast('Bought · ' + it.name);
}
function useItem(id) {
  var it = ITEMS.filter(function (x) { return x.id === id; })[0];
  if (!it) return;
  if (it.kind === 'theme') S.extra.theme = it.v;
  if (it.kind === 'voice') { S.extra.voice = it.v; window.KOE_PITCH = it.v; }
  K.saveExtra();
  K.render();
}

/* ---------------- boot ---------------- */
K.viewPractise = viewPractise;
K.viewRevise = viewRevise;
K.viewProgress = viewProgress;
K.viewShop = viewShop;
K.openGame = openGame;
K.answerOpt = answerOpt;
K.pickTile = pickTile;
K.buyItem = buyItem;
K.useItem = useItem;
K.startDrill = startDrill;
K.listenFor = listenFor;

/* extra click actions that live in this part */
document.addEventListener('click', function (ev) {
  var el = ev.target.closest ? ev.target.closest('[data-a]') : null;
  if (!el) return;
  var a = el.getAttribute('data-a'), parts = a.split(':'), arg = parts.slice(1).join(':');
  if (parts[0] === 'game') {
    if (arg === 'back') { ui.game = null; K.render(); return; }
    if (arg === 'next') { ui.game.i = (ui.game.i + 1) % ui.game.pool.length; ui.game.flipped = false; K.render(); return; }
    if (arg === 'prev') { ui.game.i = (ui.game.i - 1 + ui.game.pool.length) % ui.game.pool.length; ui.game.flipped = false; K.render(); return; }
    if (arg === 'nextround') { var name = ui.game.name; openGame(name); return; }
    if (arg === 'match') { openGame('match'); return; }
  }
  if (parts[0] === 'drill') {
    if (arg === 'end') { ui.drill = null; K.render(); return; }
    if (arg === 'next' || arg === 'no') {
      var D = ui.drill; if (!D) return;
      var id = D.list[D.i];
      K.srsUpdate(id, arg === 'next' ? 'good' : 'again', K.dayNum(K.today()));
      if (arg === 'next') D.earned += K.coins(1);
      D.i += 1; D.fb = null; ui.recState = ''; ui.recUrl = ''; K.render(); return;
    }
  }
});

window.KOE_PITCH = S.extra.voice || 1;

K.init = function () {
  document.documentElement.setAttribute('data-theme', S.extra.theme || 'cream');
  K.Voice.init();
  if (!S.prog.start) { S.prog.start = K.today(); K.saveProg(); }
  K.render();
  window.addEventListener('beforeunload', function () { K.Voice.stop(); });
};
})();
/* Koe — Part 5: settings + live tutor (Gemini / Groq / OpenRouter). */
(function () {
'use strict';
var K = window.KOE, S = K.state, ui = K.ui;
var esc = K.esc;

var KEYP = 'koe.key.v2.';
var LEGACY_KEY = 'koe.key.v1';

var PROVIDERS = {
  gemini: {
    label: 'Gemini',
    full: 'Google Gemini',
    get: 'https://aistudio.google.com/apikey',
    hint: 'Open <b>aistudio.google.com/apikey</b>, sign in with Google, tap <b>Create API key</b>. Free, no card.',
    warn: 'Google AI Studio is blocked in Hong Kong. If that page will not open for you, pick OpenRouter instead.',
    ph: 'AIza…',
    model: 'gemini-2.5-flash',
    fallbacks: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash']
  },
  groq: {
    label: 'Groq',
    full: 'Groq',
    get: 'https://console.groq.com/keys',
    hint: 'Open <b>console.groq.com/keys</b>, sign up with Google, tap <b>Create API key</b>. Free, no card, about 100 requests a day.',
    warn: 'Groq sometimes blocks Hong Kong and answers with a plain "Forbidden". If that happens, use OpenRouter instead.',
    ph: 'gsk_…',
    model: 'llama-3.3-70b-versatile',
    fallbacks: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']
  },
  openrouter: {
    label: 'OpenRouter',
    full: 'OpenRouter',
    get: 'https://openrouter.ai/keys',
    hint: 'Open <b>openrouter.ai/keys</b>, sign up with Google, tap <b>Create key</b>. Free, no card. Models ending in <b>:free</b> cost nothing.',
    warn: 'Works in Hong Kong. The free models are shared with everyone, so Koe tries a few of them and uses whichever answers first.',
    ph: 'sk-or-v1-…',
    model: 'particle-ai/particle-1:free',
    fallbacks: ['particle-ai/particle-1:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free', 'z-ai/glm-5.3:free', 'prime-intellect/intellect-4:free']
  }
};

function prov() { var p = S.extra.provider; return PROVIDERS[p] ? p : 'gemini'; }
function provDef(p) { return PROVIDERS[p || prov()]; }

function getKey(p) {
  p = p || prov();
  try {
    var v = localStorage.getItem(KEYP + p);
    if (v) return v;
    if (p === 'gemini') return localStorage.getItem(LEGACY_KEY) || '';
  } catch (e) {}
  return '';
}
function setKey(v, p) {
  p = p || prov();
  try {
    if (v) localStorage.setItem(KEYP + p, v); else localStorage.removeItem(KEYP + p);
    if (p === 'gemini' && !v) localStorage.removeItem(LEGACY_KEY);
  } catch (e) {}
}
function modelFor(p) {
  p = p || prov();
  var m = ((S.extra.models && S.extra.models[p]) || '').trim();
  // an older build could save the auto-router, which often answers with nothing: use the named default instead
  if (p === 'openrouter' && /openrouter\/free|liquid\/lfm|flint|nemotron-3\.5-lightning|scaledown/i.test(m)) m = '';
  return m || provDef(p).model;
}
function setModel(m, p) {
  p = p || prov();
  S.extra.models = S.extra.models || {};
  S.extra.models[p] = m;
  K.saveExtra();
}
function mask(k) { return k ? '••••••••' + k.slice(-4) : ''; }
function anyKey() { for (var k in PROVIDERS) { if (getKey(k)) return k; } return ''; }

var SYS = [
  'You are Koe, a warm Japanese tutor for a total beginner who is learning for a trip to Japan (she is a native English speaker from Hong Kong).',
  'Reply in EXACTLY this shape, five lines, nothing else:',
  'JP: <one short natural Japanese line, beginner level>',
  'EN: <plain English meaning of that line>',
  'ACC: <a number 0-100 for how close her LAST Japanese line was to natural. Empty if she has not spoken Japanese yet>',
  'PARTS: <mark her last line beat by beat, like su=ok,mi=bad,ma=ok. Empty if she has not spoken>',
  'TIP: <one accent fix in English: rhythm, a small sound, or a vowel length>',
  'Rules: Japanese must be short (under 12 syllables), polite form, and use words a beginner already meets (greetings, numbers, please/thank you, where is, how much, this/that).',
  'Keep the scene going: react to what she says, ask one simple question back. Never write more than one Japanese line per reply.',
  'Judge her Japanese honestly but kindly. Japanese is even-timed, so mark a beat bad when she stressed it like English, clipped a long vowel, or dropped the u in desu/masu into a full "oo".',
  'If she writes in English, answer in Japanese and gloss it.'
].join(' ');

function errText(status, body) {
  var raw = '';
  if (body && body.error) raw = body.error.message || body.error.code || '';
  else if (body && body.message) raw = body.message;
  if (status === 401 || status === 403) return 'That key was rejected (' + status + '). Check you pasted the whole key, then try again.';
  if (status === 402) return 'This key has no free credit left on that model. Try the free router or another free model.';
  if (status === 404) return 'That model does not exist on this provider. Tap Test it to pick one that does.';
  if (status === 429) return 'Free limit reached for the moment. Wait a minute, then try again.';
  if (status >= 500) return 'The provider had a hiccup (' + status + '). Try again in a moment.';
  return (typeof raw === 'string' && raw) ? raw : ('Request failed (' + status + ').');
}

function callGemini(key, model, history, cb) {
  fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYS }] },
      contents: history,
      generationConfig: { temperature: 0.85, maxOutputTokens: 240, topP: 0.95 }
    })
  }).then(function (r) {
    return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
  }).then(function (res) {
    var j = res.j || {};
    if (!res.ok || j.error) {
      var m = errText(res.status, j);
      cb({ status: res.status, msg: m, model: res.status === 404 || /model/i.test(m) }, null);
      return;
    }
    var cand = (j.candidates || [])[0];
    var text = cand && cand.content && cand.content.parts ? cand.content.parts.map(function (p) { return p.text || ''; }).join('') : '';
    if (templateEcho(text)) text = '';
    if (!text) { cb({ status: res.status, msg: 'Empty reply from the model.', model: true, empty: true }, null); return; }
    cb(null, text);
  }).catch(function (e) {
    cb({ status: 0, msg: 'Could not reach Google: ' + ((e && e.message) || 'network') }, null);
  });
}

function openAIBase(p) { return p === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://openrouter.ai/api/v1'; }

function flatText(c) {
  if (!c) return '';
  if (typeof c === 'string') return c;
  if (Object.prototype.toString.call(c) === '[object Array]') {
    return c.map(function (x) { return typeof x === 'string' ? x : ((x && (x.text || x.content)) || ''); }).join('');
  }
  if (typeof c === 'object') return c.text || c.content || '';
  return String(c);
}

// some free models think out loud in a "reasoning" field and leave "content" empty;
// if the answer shape is in there, keep it instead of losing the reply
function salvageReasoning(r) {
  if (!r || typeof r !== 'string') return '';
  var jp = r.match(/JP\s*[:：]\s*([^\n]+)/i);
  if (!jp) return '';
  var en = r.match(/EN\s*[:：]\s*([^\n]+)/i);
  var tip = r.match(/TIP\s*[:：]\s*([^\n]+)/i);
  return 'JP: ' + jp[1].trim() + (en ? '\nEN: ' + en[1].trim() : '') + (tip ? '\nTIP: ' + tip[1].trim() : '');
}

// a few small free models answer by parroting the prompt's own template back
function templateEcho(t) {
  return /<[a-z][^<>]{6,}>/i.test(t || '');
}

// on OpenRouter's shared free pool a model can be busy, gone, or answer with nothing.
// all of those mean "try the next free model", not "give up"
function retryModel(status, msg, p) {
  if (status === 404) return true;
  if (p === 'openrouter') return status === 402 || status === 429 || status >= 500 || /model|busy|rate|overload|capacity|temporar/i.test(msg || '');
  return /model/i.test(msg || '');
}

function openAIHeaders(p, key) {
  var h = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key };
  if (p === 'openrouter') {
    h['HTTP-Referer'] = 'https://audreyannau-web.github.io/koe/';
    h['X-Title'] = 'Koe';
  }
  return h;
}

function callOpenAI(p, key, model, history, cb) {
  var msgs = [{ role: 'system', content: SYS }].concat(history.map(function (m) {
    return {
      role: m.role === 'model' ? 'assistant' : 'user',
      content: (m.parts || []).map(function (x) { return x.text || ''; }).join('')
    };
  }));
  fetch(openAIBase(p) + '/chat/completions', {
    method: 'POST',
    headers: openAIHeaders(p, key),
    body: JSON.stringify({ model: model, messages: msgs, temperature: 0.85, max_tokens: (p === 'groq' ? 240 : 900) })
  }).then(function (r) {
    return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
  }).then(function (res) {
    var j = res.j || {};
    if (!res.ok || j.error) {
      var m = errText(res.status, j);
      cb({ status: res.status, msg: m, model: retryModel(res.status, m, p) }, null);
      return;
    }
    var ch = (j.choices || [])[0];
    var mess = (ch && ch.message) || {};
    var text = flatText(mess.content).trim();
    if (templateEcho(text)) text = '';
    if (!text) text = salvageReasoning(mess.reasoning);
    if (templateEcho(text)) text = '';
    if (!text) {
      var why = (ch && ch.finish_reason === 'length') ? 'That model ran out of room before it answered.' : 'Empty reply from the model.';
      cb({ status: res.status, msg: why, model: p === 'openrouter', empty: true }, null);
      return;
    }
    cb(null, text);
  }).catch(function (e) {
    cb({ status: 0, msg: 'Could not reach ' + provDef(p).full + ': ' + ((e && e.message) || 'network') }, null);
  });
}

function ask(history, cb) {
  var p = prov(), key = getKey(p);
  if (!key) { cb('nokey', null); return; }
  var list = [modelFor(p)].concat(provDef(p).fallbacks.filter(function (m) { return m !== modelFor(p); }));
  var i = 0, busy = 0, other = 0;
  var next = function () {
    if (i >= list.length) {
      if (busy && !other) cb('Every free model is busy right now (they are shared with everyone). Give it a minute and try again.', null);
      else if (busy) cb('The free models are busy or did not answer just now. Give it a minute and try again.', null);
      else cb('No model answered just now. Open settings, tap Test it to switch models, then try again.', null);
      return;
    }
    var m = list[i++], tries = 0;
    var give = function (err) {
      if (err && err.status === 429) busy++; else other++;
      next();
    };
    var attempt = function () {
      tries++;
      var done = function (err, txt) {
        if (err) {
          // a momentary "busy" often clears in a second: try the same model once more before moving on
          if (err.status === 429 && tries < 2) { setTimeout(attempt, 1300); return; }
          if (err.model) { give(err); return; }
          cb(err.msg || 'Request failed.', null);
          return;
        }
        cb(null, txt);
      };
      if (p === 'gemini') callGemini(key, m, history, done);
      else callOpenAI(p, key, m, history, done);
    };
    attempt();
  };
  next();
}

function parseReply(text) {
  var jp = '', en = '', tip = '', acc = null, parts = [];
  String(text || '').split(/\n+/).forEach(function (line) {
    var m = line.match(/^\s*(JP|EN|TIP|ACC|PARTS)\s*:\s*(.*)$/i);
    if (m) {
      var k = m[1].toUpperCase(), v = m[2].trim();
      if (k === 'JP') jp = v;
      else if (k === 'EN') en = v;
      else if (k === 'TIP') tip = v;
      else if (k === 'ACC') { var n = parseInt(v.replace(/[^0-9]/g, ''), 10); if (!isNaN(n)) acc = Math.max(0, Math.min(100, n)); }
      else if (k === 'PARTS') {
        v.split(/[,;]+/).forEach(function (chunk) {
          var mm = chunk.trim().match(/^([^\s=:]+)\s*[=:]\s*(ok|bad|right|wrong|yes|no|[✓✗])$/i);
          if (!mm) return;
          var st = /^(ok|right|yes|✓)$/i.test(mm[2]) ? 'ok' : 'bad';
          parts.push({ p: mm[1], st: st });
        });
      }
    } else if (!jp && /[\u3040-\u30ff\u4e00-\u9fff]/.test(line)) { jp = line.trim(); }
    else if (!en && line.trim()) { en = line.trim(); }
  });
  if (!jp) jp = String(text || '').trim();
  return { jp: jp.replace(/^["“]|["”]$/g, ''), en: en, tip: tip, acc: acc, parts: parts };
}

function listModels(p, key, cb) {
  var url = '', opts = {};
  if (p === 'gemini') {
    url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200';
    opts = { headers: { 'x-goog-api-key': key } };
  } else if (p === 'groq') {
    url = 'https://api.groq.com/openai/v1/models';
    opts = { headers: { 'Authorization': 'Bearer ' + key } };
  } else {
    url = 'https://openrouter.ai/api/v1/models';
    opts = { headers: openAIHeaders(p, key) };
  }
  fetch(url, opts).then(function (r) {
    return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
  }).then(function (res) {
    var j = res.j || {};
    if (!res.ok || j.error) { cb(errText(res.status, j), null); return; }
    var ids = [];
    if (p === 'gemini') {
      (j.models || []).forEach(function (m) {
        var n = (m.name || '').replace(/^models\//, '');
        if (!n) return;
        if (m.supportedGenerationMethods && m.supportedGenerationMethods.indexOf('generateContent') === -1) return;
        ids.push(n);
      });
    } else {
      (j.data || []).forEach(function (m) { if (m && m.id) ids.push(m.id); });
    }
    cb(null, ids);
  }).catch(function (e) {
    cb('Could not reach ' + provDef(p).full + ': ' + ((e && e.message) || 'network'), null);
  });
}

function pickModel(ids, p) {
  if (!ids || !ids.length) return '';
  var cur = modelFor(p);
  if (ids.indexOf(cur) !== -1) return cur;
  var prefs = provDef(p).fallbacks, i;
  for (i = 0; i < prefs.length; i++) { if (ids.indexOf(prefs[i]) !== -1) return prefs[i]; }
  if (p === 'openrouter') {
    var free = ids.filter(function (id) { return /:free$/.test(id) && !/vision|audio|image|lyria|toolcall|reasoning|omni/i.test(id); });
    if (free.length) return free[0];
    if (ids.indexOf('openrouter/free') !== -1) return 'openrouter/free';
  }
  if (p === 'gemini') {
    var g = ids.filter(function (id) { return /flash/.test(id) && !/image|tts|live|vision|embedding|thinking/.test(id); });
    if (g.length) return g[0];
  }
  var ok = ids.filter(function (id) { return !/whisper|guard|tts|embed|rerank|moderation|safety/i.test(id); });
  return ok[0] || ids[0];
}

function testKey(cb) {
  var p = prov(), key = getKey(p);
  if (!key) { cb('Paste a key first, then tap Test it.'); return; }
  listModels(p, key, function (err, ids) {
    if (err) { cb('Did not work: ' + err); return; }
    var picked = pickModel(ids, p);
    var list = [];
    [picked].concat(provDef(p).fallbacks).forEach(function (m) {
      if (m && list.indexOf(m) === -1 && (!ids.length || ids.indexOf(m) !== -1)) list.push(m);
    });
    if (!list.length && picked) list.push(picked);
    var hist = [{ role: 'user', parts: [{ text: 'Say hello to me in Japanese.' }] }];
    var i = 0, busy = 0, other = 0, dead = null;
    var next = function () {
      if (i >= list.length) {
        if (dead) { cb('Did not work: ' + (dead.msg || dead)); return; }
        if (busy && !other) { cb('Your key works, but every free model is busy right now (they are shared). Wait a minute and tap Test it again.'); return; }
        cb('The key was read, but the free models are busy or did not answer. Tap Test it again in a minute.');
        return;
      }
      var model = list[i++], tries = 0;
      var give = function (e2) {
        if (e2 && e2.status === 429) busy++; else other++;
        next();
      };
      var attempt = function () {
        tries++;
        var done = function (e2, txt) {
          if (e2) {
            if (e2.status === 401 || e2.status === 403 || e2.status === 402) { dead = e2; give(e2); return; }
            if (e2.status === 429 && tries < 2) { setTimeout(attempt, 1300); return; }
            if (e2.model) { give(e2); return; }
            other++;
            cb('Did not work: ' + (e2.msg || e2));
            return;
          }
          setModel(model, p);
          cb(null, 'Working — ' + provDef(p).full + ' · ' + model + '. Koe says: ' + parseReply(txt).jp);
        };
        if (p === 'gemini') callGemini(key, model, hist, done);
        else callOpenAI(p, key, model, hist, done);
      };
      attempt();
    };
    next();
  });
}

function startLive() {
  if (!getKey(prov())) {
    var other = anyKey();
    if (other) { S.extra.provider = other; K.saveExtra(); }
    else {
      ui.view = 'settings';
      ui.keyMsg = 'Pick a provider, paste a free key, then tap Test it. The live tutor switches on by itself.';
      K.render();
      return;
    }
  }
  var d = K.dayData(K.nextDay());
  ui.view = 'live';
  ui.live = {
    n: d.n, day: d, msgs: [], busy: false, err: '',
    chat: [{ who: 'tutor', jp: d.opener.jp, en: d.opener.en }],
    sys: 'You are at ' + d.scenario + '. The learner is practising: ' + d.title + '.'
  };
  ui.live.msgs.push({ role: 'user', parts: [{ text: ui.live.sys + ' Phrases she is practising: ' + d.phrases.map(function (x) { return x.jp; }).join('; ') + '. Keep every Japanese line short, and always fill ACC, PARTS and TIP.' }] });
  K.render();
  setTimeout(function () { K.Voice.say(d.openerKana, .8); }, 250);
}

function sendLive(text) {
  var L = ui.live;
  if (!L || !text || L.busy) return;
  L.chat.push({ who: 'you', jp: text });
  L.msgs.push({ role: 'user', parts: [{ text: text }] });
  L.busy = true; L.err = '';
  K.render();
  ask(L.msgs, function (err, reply) {
    L.busy = false;
    if (err) {
      if (err === 'nokey') L.err = 'Add a free AI key in settings to switch the live tutor on — Gemini, Groq or OpenRouter.';
      else L.err = err;
      K.render(); return;
    }
    var p = parseReply(reply);
    L.chat.push({ who: 'tutor', jp: p.jp, en: p.en, tip: p.tip, acc: p.acc, parts: p.parts });
    L.msgs.push({ role: 'model', parts: [{ text: reply }] });
    K.render();
    if (p.jp) K.Voice.say(p.jp, .8);
  });
}

function accRow(m) {
  if ((m.acc == null) && !(m.parts && m.parts.length)) return '';
  var h = '<div class="accrow">';
  if (m.acc != null) h += '<span class="pill ' + (m.acc >= 85 ? 'gold' : 'warn') + '">' + m.acc + '% there</span>';
  if (m.parts && m.parts.length) h += m.parts.map(function (x) {
    return '<span class="mora ' + (x.st === 'ok' ? 'ok' : 'bad') + '" style="min-width:0;padding:3px 7px"><span class="r">' + esc(x.p) + '</span></span>';
  }).join('');
  return h + '</div>';
}
function viewLive() {
  var L = ui.live;
  if (!L) return K.header();
  var p = prov(), key = getKey(p);
  var h = K.header();
  h += '<div class="row between" style="margin:0 0 8px"><button class="btn ghost" data-a="live:end">← Back</button><span class="pill">' + (key ? 'live · ' + esc(provDef(p).label) : 'needs a key') + '</span></div>';
  h += '<div class="eyebrow">live tutor · ' + esc(L.day.scenario) + '</div>';
  h += '<div class="card"><div class="chat">' + L.chat.map(function (m) {
    if (m.who === 'tutor') return '<div class="bub tutor"><span class="tag">Koe</span><span class="jp">' + esc(m.jp) + '</span>' + (m.en ? '<span class="en">' + esc(m.en) + '</span>' : '') + (m.tip ? '<span class="en" style="opacity:.9">💡 ' + esc(m.tip) + '</span>' : '') + accRow(m) + '</div>';
    return '<div class="bub you"><span class="tag">you</span><span class="jp">' + esc(m.jp) + '</span></div>';
  }).join('') + (L.busy ? '<div class="typing">Koe is thinking…</div>' : '') + '</div></div>';
  if (L.err) h += '<div class="banner"><span>⚠️</span><span>' + esc(L.err) + '</span></div>';
  h += '<div class="card tight"><div class="row" style="gap:8px"><input id="livein" type="text" placeholder="say it or type it…" style="flex:1;min-width:0;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--page);font-size:15px;color:var(--ink)" />' +
    '<button class="chip" data-a="live:send">Send</button></div>' +
    '<div class="spread" style="margin-top:10px;justify-content:center"><button class="chip" data-a="live:mic">🎤 speak</button><button class="chip" data-a="live:hear">🔊 hear that again</button></div></div>';
  h += '<p class="note">Koe writes a short Japanese line, says it out loud, and you answer. Your key stays on this device.</p>';
  return h;
}

function viewSettings() {
  var p = prov(), d = provDef(p), key = getKey(p);
  var h = K.header();
  h += '<div class="row between" style="margin:0 0 8px"><button class="btn ghost" data-a="back">← Back</button></div>';
  h += '<div class="eyebrow">settings</div><h1 class="title">The live tutor</h1>';
  h += '<p class="lede">Koe works without a key — the lessons, calls, games and coins are all free. Add a free AI key and the tutor becomes a real conversation partner that answers anything.</p>';
  h += '<div class="card">';
  h += '<div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--ink-soft);margin-bottom:9px">pick a provider</div>';
  h += '<div class="spread" style="margin-bottom:14px">';
  Object.keys(PROVIDERS).forEach(function (k) {
    h += '<button class="chip' + (k === p ? ' on' : '') + '" data-a="settings:prov:' + k + '">' + esc(PROVIDERS[k].label) + (getKey(k) ? ' ✓' : '') + '</button>';
  });
  h += '</div>';
  h += '<div style="font-size:13px;color:var(--ink-soft);line-height:1.5;margin-bottom:9px">' + d.hint + '</div>';
  h += '<div style="font-size:12px;color:var(--ink-soft);line-height:1.45;margin-bottom:12px">' + d.warn + '</div>';
  h += '<a class="btn wide" style="display:block;text-align:center;text-decoration:none;color:var(--ink);margin-bottom:12px" href="' + d.get + '" target="_blank" rel="noopener">Get a free ' + esc(d.label) + ' key ↗</a>';
  h += '<div class="stack">';
  h += '<input id="keyin" type="password" autocomplete="off" spellcheck="false" placeholder="' + esc(d.ph) + '  paste your key here" value="' + esc(mask(key)) + '" style="padding:13px 14px;border-radius:12px;border:1px solid var(--line);background:var(--page);font-size:15px;color:var(--ink)" />';
  h += '<div class="row" style="gap:8px"><input id="modelin" type="text" value="' + esc(modelFor(p)) + '" placeholder="' + esc(d.model) + '" style="flex:1;min-width:0;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--page);font-size:14px;color:var(--ink)" /><button class="chip" data-a="settings:save">Save</button></div>';
  h += '<div class="row" style="gap:8px"><button class="btn wide" data-a="settings:clear">Remove key</button><button class="btn primary wide" data-a="settings:test">Test it</button></div>';
  h += '</div>';
  if (ui.keyMsg) h += '<div class="banner" style="margin-top:12px"><span>🔑</span><span>' + esc(ui.keyMsg) + '</span></div>';
  h += '</div>';
  h += '<div class="card tight"><div class="row between"><span style="font-size:14px">Voice scoring</span><b style="font-size:14px">' + (S.extra.micMode === 'record' ? 'Koe scores it' : K.Mic.supported ? 'on' : 'unavailable') + '</b></div>' +
    (S.extra.micMode === 'record' ? '<button class="btn wide" style="margin-top:10px" data-a="mic:retry">Try voice scoring again</button>' : '') +
    '<div style="font-size:12px;color:var(--ink-soft);margin-top:10px;line-height:1.45">iPhone Safari has a known bug where speech scoring goes deaf after the first try. When that happens Koe records you and scores the recording herself.</div></div>';
  h += window.KOE.earsSettings ? window.KOE.earsSettings() : '';
  h += '<p class="note">Keys live only in this browser, on this device, and are sent only to the provider you picked. Everything else still works with no key.</p>';
  return h;
}

function readKeyInput() {
  var ki = document.getElementById('keyin');
  var v = ki ? ki.value.trim() : '';
  if (!v || v.indexOf('••') === 0) return '';
  return v;
}

document.addEventListener('click', function (ev) {
  var el = ev.target.closest ? ev.target.closest('[data-a]') : null;
  if (!el) return;
  var a = el.getAttribute('data-a'), parts = a.split(':'), arg = parts.slice(1).join(':');
  if (parts[0] === 'settings') {
    if (parts[1] === 'prov') {
      var typed = readKeyInput();
      if (typed) setKey(typed, prov());
      var mi0 = document.getElementById('modelin');
      if (mi0 && mi0.value.trim()) setModel(mi0.value.trim(), prov());
      if (PROVIDERS[parts[2]]) { S.extra.provider = parts[2]; K.saveExtra(); }
      ui.keyMsg = '';
      K.render(); return;
    }
    if (arg === 'save') {
      var typedKey = readKeyInput();
      if (typedKey) setKey(typedKey);
      var mi = document.getElementById('modelin');
      if (mi && mi.value.trim()) setModel(mi.value.trim());
      ui.keyMsg = getKey() ? ('Saved. The live tutor uses ' + provDef().full + ' · ' + modelFor() + '.') : 'No key saved yet.';
      K.render(); return;
    }
    if (arg === 'clear') { setKey(''); ui.keyMsg = 'Key removed from this device.'; K.render(); return; }
    if (arg === 'test') {
      ui.keyMsg = 'Testing…';
      K.render();
      testKey(function (err, ok) {
        ui.keyMsg = err || ok;
        K.render();
      });
      return;
    }
  }
  if (parts[0] === 'live') {
    if (arg === 'end') { K.Voice.stop(); ui.view = 'today'; ui.live = null; K.render(); return; }
    if (arg === 'send') {
      var inp = document.getElementById('livein');
      var txt = inp ? inp.value.trim() : '';
      if (txt) { inp.value = ''; sendLive(txt); }
      return;
    }
    if (arg === 'hear') {
      var L = ui.live;
      if (!L) return;
      for (var i = L.chat.length - 1; i >= 0; i--) if (L.chat[i].who === 'tutor') { K.Voice.say(L.chat[i].jp, .8); return; }
      return;
    }
    if (arg === 'mic') {
      var go = function () {
        ui.liveListening = true; K.render();
        K.Mic.listen(function (res) {
          ui.liveListening = false;
          if (!res.ok) { K.toast('Did not catch that'); K.render(); return; }
          sendLive(res.text);
        });
      };
      if (K.Mic.primed || !navigator.mediaDevices) { go(); return; }
      K.Mic.prime().then(function (ok) { if (!ok) { K.toast('Mic blocked'); K.render(); return; } go(); });
      return;
    }
  }
});

K.startLive = startLive;
K.viewLive = viewLive;
K.viewSettings = viewSettings;
K.getKey = getKey;
K.provider = prov;
K.init = function () {
  document.documentElement.setAttribute('data-theme', S.extra.theme || 'cream');
  K.Voice.init();
  if (!S.prog.start) { S.prog.start = K.today(); K.saveProg(); }
  K.render();
  window.addEventListener('beforeunload', function () { K.Voice.stop(); });
};
K.init();
})();

/* Koe — Part 6: Koe's ears. Koe listens to the recording and scores it herself. */
(function () {
'use strict';
var K = window.KOE, S = K.state, ui = K.ui;
var esc = K.esc;

function pctOf(a, p) {
  if (!a || !a.length) return 0;
  var b = a.slice().sort(function (x, y) { return x - y; });
  var i = Math.min(b.length - 1, Math.max(0, Math.round((b.length - 1) * p)));
  return b[i];
}
function median(a) { return pctOf(a, 0.5); }

function envelope(data, sr) {
  var hopS = Math.max(1, Math.round(sr * 0.01));
  var winS = Math.max(hopS * 2, Math.round(sr * 0.03));
  var rms = [], s, i;
  for (s = 0; s + winS <= data.length; s += hopS) {
    var sum = 0;
    for (i = 0; i < winS; i++) { var v = data[s + i]; sum += v * v; }
    rms.push(Math.sqrt(sum / winS));
  }
  var sm = rms.slice();
  for (i = 1; i < rms.length - 1; i++) sm[i] = (rms[i - 1] + rms[i] * 2 + rms[i + 1]) / 4;
  return { rms: sm, hopS: hopS, winS: winS, dt: hopS / sr, sr: sr };
}

function pitchAt(data, start, n, sr) {
  if (n < 200 || start + n > data.length) return 0;
  var norm = 0, i;
  for (i = 0; i < n; i++) norm += data[start + i] * data[start + i];
  if (norm <= 1e-7) return 0;
  var minLag = Math.max(2, Math.floor(sr / 420)), maxLag = Math.ceil(sr / 70);
  if (maxLag >= n - 2) maxLag = n - 3;
  var vals = [], lag, best = 0, bestLag = 0;
  for (lag = minLag; lag <= maxLag; lag++) {
    var s = 0;
    for (i = 0; i < n - lag; i++) s += data[start + i] * data[start + i + lag];
    s = s / norm;
    vals.push(s);
    if (s > best) { best = s; bestLag = lag; }
  }
  if (!bestLag || best < 0.3) return 0;
  for (i = 0; i < vals.length; i++) {
    if (vals[i] >= best * 0.88 && vals[i] > 0.3) { bestLag = minLag + i; break; }
  }
  return sr / bestLag;
}

function pitchRange(env, data, peak) {
  var r = env.rms, out = [], i, n = Math.round(env.sr * 0.035);
  for (i = 3; i < r.length - 3; i += 2) {
    if (r[i] < peak * 0.22) continue;
    var start = i * env.hopS - Math.round(n / 2);
    if (start < 0) start = 0;
    var f = pitchAt(data, start, n, env.sr);
    if (f > 70 && f < 460) out.push(f);
  }
  if (out.length < 6) return null;
  var med = median(out);
  var keep = out.filter(function (f) { return f > med * 0.72 && f < med * 1.45; });
  if (keep.length < 5) return null;
  var lo = pctOf(keep, 0.1), hi = pctOf(keep, 0.9);
  if (!lo || !hi || hi <= lo) return 0;
  var st = 12 * Math.log(hi / lo) / Math.LN2;
  if (st < 0.4 || st > 16) return null;
  return st;
}

function voicedRuns(env) {
  var r = env.rms, dt = env.dt, i, peak = 0;
  for (i = 0; i < r.length; i++) if (r[i] > peak) peak = r[i];
  if (peak < 0.005) return { peak: peak, runs: [], quiet: true, noise: 0 };
  var noise = pctOf(r, 0.15);
  var thr = Math.min(Math.max(peak * 0.09, noise * 1.5), peak * 0.32);
  var runs = [], start = -1;
  for (i = 0; i < r.length; i++) {
    if (r[i] >= thr) { if (start < 0) start = i; }
    else if (start >= 0) { runs.push([start, i - 1]); start = -1; }
  }
  if (start >= 0) runs.push([start, r.length - 1]);
  var merged = [];
  for (i = 0; i < runs.length; i++) {
    if (merged.length && (runs[i][0] - merged[merged.length - 1][1]) * dt < 0.05) merged[merged.length - 1][1] = runs[i][1];
    else merged.push(runs[i]);
  }
  return { peak: peak, thr: thr, noise: noise, runs: merged, quiet: false };
}

function analyse(data, sr, beats) {
  var env = envelope(data, sr);
  var v = voicedRuns(env);
  var out = { ok: false, beats: beats || 0, quiet: !!v.quiet, peak: v.peak, voiced: 0, gaps: 0, sounds: 0, dur: 0, cv: 0, even: 0, pitch: null, flat: null, ratio: 0, air: 0, flow: 0, score: 0, exp: Math.max(0.4, (beats || 5) * 0.13) };
  if (!v.runs.length) return out;
  var i, dt = env.dt;
  var voiced = 0, gaps = 0;
  for (i = 0; i < v.runs.length; i++) {
    voiced += (v.runs[i][1] - v.runs[i][0] + 1) * dt;
    if (i) { var g = (v.runs[i][0] - v.runs[i - 1][1]) * dt; if (g > 0.13) gaps++; }
  }
  out.ok = true;
  out.voiced = voiced;
  out.gaps = gaps;
  out.dur = (v.runs[v.runs.length - 1][1] - v.runs[0][0]) * dt;
  out.sounds = v.runs.length;
  var vals = [], mean = 0;
  for (i = v.runs[0][0]; i <= v.runs[v.runs.length - 1][1]; i++) { vals.push(env.rms[i]); mean += env.rms[i]; }
  mean = mean / Math.max(1, vals.length);
  var sd = 0;
  for (i = 0; i < vals.length; i++) sd += Math.pow(vals[i] - mean, 2);
  sd = Math.sqrt(sd / Math.max(1, vals.length));
  out.cv = mean ? sd / mean : 0;
  out.even = Math.max(0, Math.min(1, 1 - (out.cv - 0.45) / 0.5));
  out.pitch = pitchRange(env, data, v.peak);
  out.flat = out.pitch == null ? null : Math.max(0, Math.min(1, 1 - (out.pitch - 4) / 6.5));
  var ratio = voiced / out.exp;
  out.ratio = ratio;
  out.air = ratio < 0.5 ? Math.max(0, ratio / 0.5) : ratio > 3 ? Math.max(0.4, 3 / ratio) : 1;
  out.flow = Math.max(0, Math.min(1, 1 - gaps * 0.35));
  /* the score is the shape of the sound: even loudness, flat pitch, no holes.
     airtime only gates it, so a fast natural take is never punished for being quick */
  var w = out.flat == null ? [0.62, 0, 0.38] : [0.44, 0.34, 0.22];
  out.score = Math.round(100 * (w[0] * out.even + w[1] * (out.flat || 0) + w[2] * out.flow));
  if (ratio < 0.5) out.score = Math.min(out.score, Math.round(100 * (0.35 + 0.65 * ratio / 0.5)));
  if (voiced < 0.15) { out.quiet = true; out.score = 0; }
  return out;
}

function decodeMono(arrayBuffer) {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return Promise.reject(new Error('no audio'));
  var ctx = new AC();
  return new Promise(function (res, rej) {
    var done = function (buf) {
      var ch = buf.numberOfChannels, n = buf.length, out = new Float32Array(n), c, i;
      for (c = 0; c < ch; c++) {
        var d = buf.getChannelData(c);
        for (i = 0; i < n; i++) out[i] += d[i] / ch;
      }
      try { ctx.close(); } catch (e) {}
      res({ data: out, sr: buf.sampleRate });
    };
    var bad = function (e) { try { ctx.close(); } catch (_) {} rej(e || new Error('decode')); };
    try {
      var p = ctx.decodeAudioData(arrayBuffer, done, bad);
      if (p && p.then) p.then(done).catch(bad);
    } catch (e) { bad(e); }
  });
}

/* ---------- Groq, only if a key is already on the device and the network allows it ---------- */
var GROQ_STT = 'https://api.groq.com/openai/v1/audio/transcriptions';
function groqKey() { try { return (K.getKey && K.getKey('groq')) || ''; } catch (e) { return ''; } }
function extFor(t) {
  t = String(t || '');
  if (/mp4|m4a|aac/.test(t)) return 'm4a';
  if (/webm/.test(t)) return 'webm';
  if (/wav/.test(t)) return 'wav';
  if (/mpeg|mp3/.test(t)) return 'mp3';
  if (/ogg/.test(t)) return 'ogg';
  return 'm4a';
}
function audioBlob(url) {
  if (K.Rec && K.Rec.blob && K.Rec.url === url) return Promise.resolve(K.Rec.blob);
  return fetch(url).then(function (r) { return r.blob(); });
}
function transcribe(url, phrase) {
  return audioBlob(url).then(function (blob) {
    var fd = new FormData();
    fd.append('file', blob, 'koe.' + extFor(blob.type));
    fd.append('model', 'whisper-large-v3-turbo');
    fd.append('language', 'ja');
    fd.append('response_format', 'json');
    fd.append('temperature', '0');
    if (phrase && phrase.kana) fd.append('prompt', phrase.kana + '。');
    return fetch(GROQ_STT, { method: 'POST', headers: { 'Authorization': 'Bearer ' + groqKey() }, body: fd });
  }).then(function (r) {
    return r.text().then(function (t) { return { ok: r.ok, status: r.status, t: t }; });
  }).then(function (res) {
    var j = {};
    try { j = JSON.parse(res.t); } catch (e) {}
    if (!res.ok) { var e = new Error('stt ' + res.status); e.status = res.status; throw e; }
    var txt = (j.text || '').trim();
    if (!txt) { var e2 = new Error('empty'); e2.status = 0; throw e2; }
    return txt;
  });
}

/* ---------- the run ---------- */
var runSeq = 0;
function earsRun(phrase, url, done) {
  var id = ++runSeq;
  ui.earsRunId = id; ui.earsBusy = true; ui.earsFail = ''; K.render();
  var finish = function (fb) {
    if (ui.earsRunId !== id) return;
    ui.earsBusy = false;
    done(fb);
  };
  setTimeout(function () { if (ui.earsRunId === id && ui.earsBusy) fail(); }, 9000);
  var local = function () {
    return audioBlob(url).then(function (b) { return b.arrayBuffer(); })
      .then(decodeMono)
      .then(function (a) {
        var parts = K.phraseParts(phrase);
        return earsFb(phrase, parts, analyse(a.data, a.sr, parts.length));
      });
  };
  var fail = function () {
    if (ui.earsRunId !== id) return;
    ui.earsBusy = false;
    ui.earsFail = 'Koe could not read that recording.';
    K.render();
  };
  if (!groqKey()) { local().then(finish).catch(fail); return; }
  transcribe(url, phrase).then(function (text) {
    var sc = K.scorePhrase(phrase, text);
    if (sc.kanji && sc.score < 45) return local();
    sc.ai = true;
    return sc;
  }).then(finish).catch(function () { local().then(finish).catch(fail); });
}

function earsApply(fb) {
  if (!fb) { K.render(); return; }
  if (fb.score != null) K.noteAcc(fb.score);
  if (ui.call) { if (K.callScored) K.callScored(ui.call, activePhrase(), fb); return; }
  if (ui.drill) { ui.drill.fb = fb; if (fb.score != null) ui.drill.earned += K.coins(fb.score >= 65 ? 2 : 1); K.render(); return; }
  var L = ui.L;
  if (!L) { K.render(); return; }
  L.fb = fb;
  if (fb.score != null) L.earned += K.coins(fb.score >= 85 ? 3 : 2);
  if (L.stage === 'talk') { if (K.talkScored) K.talkScored(fb); return; }
  K.render();
}
function activePhrase() {
  if (ui.call) {
    var C = ui.call;
    var ct = C.day.turns[Math.min(C.ti, C.day.turns.length - 1)];
    return K.PHRASES[ct.id] ? K.PHRASES[ct.id].p : null;
  }
  if (ui.drill) { var D = ui.drill; if (D.i < D.list.length) return K.PHRASES[D.list[D.i]] ? K.PHRASES[D.list[D.i]].p : null; }
  var L = ui.L;
  if (!L) return null;
  if (L.stage === 'talk') {
    var t = L.day.turns[Math.min(L.ti, L.day.turns.length - 1)];
    return K.PHRASES[t.id] ? K.PHRASES[t.id].p : null;
  }
  return L.day.phrases[L.pi] || L.day.phrases[0];
}

/* ---------- cards ---------- */
function playRow(phrase) {
  if (!ui.recUrl && !phrase) return '';
  var h = '<div class="spread" style="margin-top:12px;flex-wrap:wrap">';
  if (ui.recUrl) h += '<button class="chip" data-a="play:rec">▶ your recording</button>';
  if (phrase && phrase.kana) h += '<button class="chip" data-a="say:' + esc(phrase.kana) + '">🔊 Koe</button>';
  return h + '</div>';
}
function earsBusyCard() {
  return '<div class="card tight" style="margin-top:14px"><div class="row between"><span class="pill">koe is listening…</span><span class="heard">scoring your recording</span></div>' +
    '<p class="note" style="text-align:left;margin-top:8px">Hearing the length, the evenness, the pitch and the flow. One second.</p></div>';
}
function earsFb(phrase, parts, m) {
  var fb = { ears: true, m: m, morae: parts, total: parts.length, heard: '' };
  if (!m.ok) {
    fb.score = 0; fb.verdict = 'missed'; fb.okCount = 0; fb.status = []; fb.parts = [];
    fb.quiet = !!m.quiet;
    fb.fixes = [m.quiet ? 'Nothing came through. Tap record, wait for the ring, then speak straight away.' : 'Koe could not find your voice in that recording. Record again and start speaking right after the tap.'];
    fb.next = ['Record once more and say the whole line in one breath.'];
    return fb;
  }
  fb.score = m.score;
  fb.verdict = m.score >= 85 ? 'clean' : m.score >= 65 ? 'close' : m.score >= 40 ? 'shaky' : 'missed';
  fb.okCount = Math.round(m.score / 100 * parts.length);
  var fixes = [], next = [];
  var expTxt = (Math.round(m.exp * 10) / 10) + 's';
  var gotTxt = (Math.round(m.voiced * 10) / 10) + 's';
  if (m.ratio < 0.5) fixes.push('Koe only caught ' + gotTxt + ' of sound for ' + parts.length + ' beats. Let the last beat finish before you stop.');
  else if (m.ratio > 3) fixes.push('You stretched it to ' + gotTxt + ' — the line lives at about ' + expTxt + '. Say it a touch brisker, same beat each.');
  if (m.even < 0.6) fixes.push('Your loudness swung: you punched some beats and swallowed others. Same weight on every beat, like counting.');
  if (m.flat != null && m.flat < 0.55) fixes.push('Your pitch moved about ' + Math.round(m.pitch) + ' semitones. That is English stress. Keep it on one level, like reading a list.');
  if (m.gaps > 1) fixes.push('You paused inside the line ' + m.gaps + ' times. Keep it continuous, one breath.');
  if (!fixes.length && m.score < 85) {
    var weak = 'even';
    var e = m.even, f = (m.flat == null ? 2 : m.flat), fl = m.flow;
    if (f < e && f < fl) weak = 'pitch'; else if (fl < e && fl < f) weak = 'flow';
    if (weak === 'pitch') fixes.push('A little pitch movement crept in. Keep the whole line on one level, no lift at the end.');
    else if (weak === 'flow') fixes.push('Keep it in one breath — no pause in the middle of the line.');
    else fixes.push('Your loudness still wobbles a little. Same weight on every beat, like counting.');
  }
  if (!fixes.length) fixes.push(m.flat == null ? 'Even and steady — that is the Japanese shape. Do it once more without looking.' : 'Even, flat, right length — that is the Japanese shape. Do it once more without looking.');
  if (m.score < 85) next.push('Record again aiming for ' + Math.min(95, Math.round(m.score + 15)) + '% or better.');
  else next.push('Say it once with your eyes off the screen — that is the real test.');
  if (phrase && phrase.casual) next.push('Now try the local version above — that is how people really say it.');
  fb.fixes = fixes.slice(0, 2);
  fb.next = next.slice(0, 2);
  return fb;
}
function earsCard(fb, phrase) {
  if (!fb || !fb.ears) return '';
  var m = fb.m || {};
  var cls = fb.score >= 85 ? 'good' : fb.score >= 65 ? 'mid' : 'low';
  var h = '<div class="card tight" style="margin-top:14px">';
  h += '<div class="row between"><span class="pill gold">koe listened</span><span class="heard">on this phone · nothing uploaded</span></div>';
  h += '<div class="score ' + cls + '"><div class="num">' + fb.score + '<span style="font-size:16px">%</span></div><div><div class="verdict">' + esc(fb.verdict) + ' · shape of the sound</div><div class="heard">Koe scored your recording itself</div></div></div>';
  if (m.ok) {
    var pace = (Math.round(m.voiced * 10) / 10) + 's / ' + (Math.round(m.exp * 10) / 10) + 's';
    h += '<div class="spread" style="margin-top:12px;gap:6px;flex-wrap:wrap">' +
      '<span class="pill" style="font-size:12px">length ' + pace + '</span>' +
      '<span class="pill" style="font-size:12px">even ' + (m.even >= 0.7 ? '✓' : m.even >= 0.5 ? '~' : '✗') + '</span>' +
      '<span class="pill" style="font-size:12px">pitch ' + (m.flat == null ? '—' : m.flat >= 0.7 ? 'flat ✓' : m.flat >= 0.45 ? 'flat ~' : 'moving ✗') + '</span>' +
      '<span class="pill" style="font-size:12px">flow ' + (m.gaps > 1 ? '✗' : m.gaps === 1 ? '~' : '✓') + '</span></div>';
  }
  if (fb.fixes && fb.fixes.length) h += '<ul class="tips">' + fb.fixes.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
  if (fb.next && fb.next.length) h += nextBlock(fb.next);
  h += '<p class="note" style="text-align:left;margin-top:10px">This one scores the shape of your sound — length, evenness, pitch, flow. Word-by-word needs speech recognition; when Safari lets it work, tap “try voice scoring” and you get that instead.</p>';
  h += playRow(phrase);
  return h + '</div>';
}
function nextBlock(steps) {
  return '<div class="next"><div class="coach-h">to the next level</div><ol>' + steps.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol></div>';
}
function earsSettings() {
  var g = groqKey();
  return '<div class="card tight"><div class="row between"><span style="font-size:14px">Koe\'s ears</span><b style="font-size:14px">' + (g ? 'this phone + Groq' : 'this phone') + '</b></div>' +
    '<div style="font-size:12px;color:var(--ink-soft);margin-top:10px;line-height:1.45">Koe listens to your recording and scores it herself: length, evenness, pitch, flow. ' +
    (g ? 'A Groq key is saved, so when Groq is reachable she also turns your voice into text and marks it word by word.' : 'Your voice never leaves the phone. Word-by-word marks need a speech service that works in Hong Kong — iPhone Safari\'s own one is the only one that does right now.') +
    '</div></div>';
}

K.earsRun = earsRun;
K.earsApply = earsApply;
K.earsCard = earsCard;
K.earsBusyCard = earsBusyCard;
K.earsSettings = earsSettings;
K.playRow = playRow;
K.earsKey = groqKey;
K.earsFb = earsFb;
K.earsAnalyse = analyse;
})();
