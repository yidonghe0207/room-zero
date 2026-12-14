// Room Zero · reading the text.
// v11: six emotions (lonely, warm, sad, oppressive, calm, joyful), read by a small language model on this computer
// (js/text.js); plus the things the text says outright (time of day, rain, objects), found by plain patterns.
// The word list below is now only a fallback, if the model cannot load, and the source of the words that linger
// in the reading animation when the model gives no clause highlights.
export const EMO = [['lonely', 'lonely'], ['warm', 'warm'], ['sad', 'sad'], ['oppress', 'oppressive'], ['calm', 'calm'], ['joyful', 'joyful']];

// Chinese and English. English entries match whole words with common endings (s, ed, ing...); a trailing * marks a stem ('argu*' finds 'argued').
const LEX = {
  lonely: ['一个人', '独自', '孤独', '孤单', '寂寞', '空荡', '空了', '没有人', '没人', '只有我', '只剩', '剩下我', '走后', '离开', '异乡', '等你', '等他', '等她', '一人', '无人', '空着', '没有动过', '没回来', '不在了',
    'alone', 'lonely', 'loneliness', 'empty', 'by myself', 'on my own', 'nobody', 'no one', 'after he left', 'after she left', 'after they left', 'moved out', 'half empty', 'untouched', "hasn't been touched", 'far from home', 'abroad', 'only me', 'waiting for', 'silence', 'silent'],
  warm: ['妈妈', '母亲', '爸爸', '外婆', '奶奶', '爷爷', '回家', '阳光', '温暖', '暖和', '拥抱', '笑', '猫', '狗', '煲汤', '饭', '一起', '朋友', '毛毯', '被子', '午后', '晒', '茶', '热汤', '周日', '过年',
    'mom', 'mum', 'mother', 'dad', 'father', 'grandma', 'grandmother', 'grandpa', 'grandfather', 'home', 'sunlight', 'sunshine', 'warm', 'hug', 'laugh', 'smil*', 'cat', 'dog', 'soup', 'cooking', 'dinner', 'together', 'friend', 'blanket', 'quilt', 'afternoon', 'tea', 'sunday', 'holiday', 'christmas', 'cozy', 'cosy'],
  sad: ['哭', '眼泪', '泪', '难过', '悲伤', '伤心', '去世', '离世', '失去', '葬礼', '再也', '想念', '怀念', '遗物', '收拾她', '收拾他', '分手', '医院', '病', '照片', '灰', '没有动过',
    'sad', 'cry', 'cried', 'tears', 'sorrow', 'grief', 'griev*', 'died', 'passed away', 'funeral', 'lost', 'loss', 'never again', 'miss', 'hospital', 'ill', 'sick', 'photo', 'dust', 'broke up', 'gone', 'belongings', 'clear out', 'cleared out', 'pack up', 'untouched', "hasn't been touched"],
  oppress: ['压抑', '窒息', '喘不过', '闷', '挤', '狭小', '逼仄', '隔间', '天花板很低', '关着', '锁', '吵', '争吵', '吵架', '加班', '考试', '考研', '催', '整夜', '害怕', '焦虑', '失眠', '没有窗', '透不过',
    'trapped', 'suffocat*', 'cramped', 'narrow', 'tiny', 'low ceiling', 'ceiling was low', 'no window', 'windowless', 'locked', 'shout', 'yell', 'argu*', 'fight', 'overtime', 'exam', 'deadline', 'all night', 'afraid', 'fear', 'anxious', 'anxiety', 'insomnia', "couldn't sleep", "can't breathe", 'cubicle', 'pressure', 'stuffy', 'buzz*'],
  calm: ['安静', '宁静', '平静', '慢慢', '清晨', '早晨', '风', '窗帘', '鸟', '读书', '醒来', '干净', '整齐', '呼吸', '海', '树', '小雨', '睡着', '晨光',
    'calm', 'quiet', 'peace', 'slowly', 'morning', 'dawn', 'early', 'breeze', 'wind', 'curtain', 'bird', 'reading', 'woke', 'clean', 'tidy', 'breath', 'sea', 'ocean', 'tree', 'drizzl*', 'light rain', 'asleep', 'soft'],
  joyful: ['开心', '快乐', '高兴', '欢乐', '兴奋', '笑声', '大笑', '生日', '派对', '聚会', '庆祝', '跳舞', '唱歌', '音乐', '蛋糕', '礼物', '玩', '热闹',
    'happy', 'happiness', 'joy', 'joyful', 'glad', 'laugh*', 'party', 'birthday', 'celebrat*', 'danc*', 'sing*', 'music', 'cake', 'gift', 'present', 'fun', 'excited', 'cheer*', 'play*'],
};

const CONSTRAINTS = [
  ['time', 'night', /深夜|半夜|凌晨|夜里|晚上|夜晚|整夜|月光|\bnight|midnight|moonlight|\bevening|tonight/i],
  ['time', 'dusk', /黄昏|傍晚|日落|夕阳|\bdusk|sunset|twilight/i],
  ['time', 'morning', /清晨|早晨|早上|天亮|晨光|morning|\bdawn|sunrise/i],
  ['time', 'day', /下午|午后|中午|阳光|白天|晒|afternoon|\bnoon|sunlight|sunshine|daytime/i],
  ['rain', true, /雨|\brain|drizzl/i],
  ['noWindow', true, /没有窗|无窗|没窗|no window|windowless|without a window/i],
  ['lampOff', true, /没有灯|没开灯|关了灯|关灯|黑暗里|一片黑|lights? off|in the dark|no light|lights out/i],
  ['lamp', true, /灯|台灯|\blamp|bulb/i],
  ['clock', true, /钟|闹钟|滴答|clock|\balarm|ticking/i],
  ['tv', true, /电视|\btv\b|television/i],
  ['plant', true, /植物|盆栽|绿萝|花盆|\bplant|pothos/i],
  ['vase', true, /花瓶|一束花|\bvase|bouquet/i],
  ['mirror', true, /镜子|镜|mirror/i],
  ['books', true, /书|\bbooks?\b|novel/i],
  ['desk', true, /书桌|写字|作业|桌子|\bdesk|homework/i],
  ['chair', true, /椅子|\bchairs?\b|armchair/i],
];

export function constraints(text) {
  const c = {};
  for (const [k, v, re] of CONSTRAINTS) if (c[k] === undefined && re.test(text)) c[k] = v;
  if (c.lampOff) delete c.lamp;
  return c;
}

// every place a lexicon entry occurs, as [start, end]
const ASCII = /^[\x00-\x7f]+$/, RE = new Map();
function findAll(text, word) {
  if (!ASCII.test(word)) { const out = []; let i = text.indexOf(word); while (i >= 0) { out.push([i, i + word.length]); i = text.indexOf(word, i + 1); } return out; }
  let re = RE.get(word);
  if (!re) {
    const stem = word.endsWith('*'), w = word.replace(/\*$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp("(?<![a-z0-9'])" + w + (stem ? "[a-z']*" : '(?:s|es|ed|d|ing|ly)?') + '(?![a-z])', 'gi');
    RE.set(word, re);
  }
  return [...text.matchAll(re)].map(m => [m.index, m.index + m[0].length]);
}

// spans of emotion-bearing words, used by the reading animation (these words linger longest)
export function marks(text) {
  const out = [];
  for (const [ax] of EMO) for (const w of LEX[ax]) for (const [i, e] of findAll(text, w)) out.push([i, e, ax]);
  return out;
}

function lexicon(text) {
  const w = {};
  for (const [ax] of EMO) {
    let n = 0;
    for (const word of LEX[ax]) n += findAll(text, word).length;
    w[ax] = 0.08 + 0.9 * (1 - Math.exp(-0.75 * n));
  }
  const top = Math.max(...Object.values(w));
  if (top < 0.3) { w.lonely = Math.max(w.lonely, 0.35); w.calm = Math.max(w.calm, 0.3); }
  return w;
}

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
export { store };

/* v11 · the reader. The cover's sentences were read ahead of time by the same model (train/read_covers.mjs ->
   assets/data/cover_readings.json), so the cover does not wait for it; anything you write is read here, live.
   v12: the model runs in its own worker (js/worker.js), so the page keeps moving while it reads. */
let readerP = null, covers = null;
export function reader() {
  if (!readerP) readerP = (async () => {
    const { call } = await import('./wclient.js');
    await call('reader', 'reader:load');
    return {
      read: text => call('reader', 'read', { text }),
      spans: (text, onSpan) => call('reader', 'spans', { text }, onSpan),
    };
  })();
  readerP.catch(() => { readerP = null; });
  return readerP;
}
async function coverReadings() {
  if (!covers) covers = fetch('../assets/data/cover_readings.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
  return covers;
}
export function fromLexicon(text) {
  const w = lexicon(text), k = {}; let t = 0;
  for (const [ax] of EMO) { k[ax] = Math.pow(w[ax], 2.2); t += k[ax]; }
  for (const [ax] of EMO) k[ax] /= t;
  return { w, q: k, src: 'lexicon' };
}
// { w: six intensities 0..1, q: six shares (sum 1), v: calibrated scores, src }
export async function readText(text, { live = true } = {}) {
  const cv = (await coverReadings())[text];
  if (cv) return { ...cv, src: 'nli (read ahead)' };
  const cache = store.get('rz13:emo', {});
  if (cache[text]) return { ...cache[text], src: (cache[text].by || 'nli') + ' (cached)' };
  if (!live) return fromLexicon(text);
  try {
    const R = await reader(), r = await R.read(text);
    const keep = { w: r.w, q: r.q, v: r.v, ms: r.ms, by: r.src };
    cache[text] = keep; const ks = Object.keys(cache); if (ks.length > 60) delete cache[ks[0]];
    store.set('rz13:emo', cache);
    return { ...keep, src: r.src || 'nli' };
  } catch (e) { console.warn('text model failed, using the word list', e); return fromLexicon(text); }
}
// the clauses that carried each emotion: [start, end, emotion|null, strength], one at a time through onSpan
export async function readSpans(text, onSpan) {
  try { const R = await reader(); return await R.spans(text, onSpan); } catch (e) { return []; }
}

export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0) * 4294967296 + (h1 >>> 0)) % 2147483647;
}
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
