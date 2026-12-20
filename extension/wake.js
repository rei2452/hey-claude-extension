// 音声認識が書き取った文字から、合言葉「ヘイ、クロード」を見つける。
// Chromeの日本語認識は合言葉を「へクロ人」「へえクロード」「フェイクロード」などと書き取る。

const CLAUDE = '(?:くろ[ーうお]?ど|くろ人|蔵人|claude)';
// どこにあっても合言葉とみなす形
const ANYWHERE = new RegExp('(?:へい|ふぇい|hey)' + CLAUDE);
// 「ここへクロードを」の「へ」などと区別できないので、話し始めのときだけ合言葉とみなす形
const AT_START = new RegExp('^(?:(?:へ[えぇー]*|ふぇ|平|塀|兵)' + CLAUDE + '|平ろーど)');
// 合言葉の途中で止まっている形。ゆっくり言ったときや、書き取りが遅れたときに間が空く
const HALFWAY = /^(?:へ[いえぇー]*|ふぇい?|hey|平|塀|兵)(?:く|くろ[ーうお]?)?$/;
// 「へえ、クロードって便利だね」のように、呼びかけではなく話題にしているときの続き。
// 助詞は必ずひらがなで書き取られるので、カタカナを直す前の文字で調べる(「デザイン」の「デ」は助詞ではない)。
// 助詞のあとが漢字・カタカナなら話題とみなす。ひらがなが続くと「とりあえず」「できるだけ」「はい」などの言い出しと
// 区別しにくいので、言い出しにはまず出てこない形だけを挙げる。迷うものは、呼びかけを聞き逃さないよう反応する側に倒す。
const TOPIC = new RegExp('^(?:って|を|[がはにのとで](?![ぁ-んー])|も(?![ぁ-んー一])'
  + '|が(?:い[いくる]|あ[るっり]|で[きて]|す[きご]|や|つ[かく]|ど|な[いん]|わか)'
  + '|は(?:いい[ねな]|ある|す[ごぐ]|で[きはす]|ど[うこん]|とて|な[んい]|も[うっ]|ま[だじ]|わ[かた]|よ[くか]|こ[うれん]|そ[うれん]|おも)'
  + '|に(?:つ[いか]|な[っる]|き[いく]|や[らっ]|おし|し[てた]|も|は|よ[るっ]|で|ま[かだ])'
  + '|の(?:こ[とれ]|ほ[うん]|よう|お[かす]|つ[かも]|い[いうる]|あ[とれる]|ど[これっ]|せい|や[りつ]|な[かまに]|は|ま[えま]|すご)'
  + '|と(?:い[うっえ]|は|か[がはをの]|の(?!さま)|ど[っれ]|わ[かた]|あそ|しゃべ)'
  + '|で(?:も(?:でき|いい[んのか]|つか)|す|した|はな[いく]|はでき|い[いけ]|ある|な[いん]|つ[くか]|や[るっ])'
  + '|も(?:い[いるけ]|で[きす]|あ[るり]|す[ごき]|つか|な[いん]|よ[くさ]|ど[うん]|そ[うれ]|わ[かり]))');
// 話題なのか頼みごとなのか、次の文字を待たないと分からない続き
const UNCLEAR = /^(?:[がはにのとでもっ]|が[いあです]|は[いなでまも]|はいい|に[きなし]|の[どこ]|と[いどか]|で[もはいな]|でもいい?|も[いつよ])$/;
// 「ヘイ」とはっきり書き取れたら、話題かどうかは調べない
const CLEAR = /^(?:へい|hey)/;

/** 空白と記号を除く。 */
export const clean = text => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');

/** カタカナをひらがなにそろえる。文字数は変わらない。 */
const toHiragana = text => text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

export const normalize = text => toHiragana(clean(text));

export class WakeDetector {
  /** gapMs: これだけ文字が増えなければ、次の言葉を話し始めとみなす。heyGapMs: 合言葉の途中に限り、ここまでは待つ。
   *  holdMs: 続きの言葉を待つ時間。 */
  constructor({ gapMs = 700, heyGapMs = 1500, holdMs = 600 } = {}) {
    this.gapMs = gapMs;
    this.heyGapMs = heyGapMs;
    this.holdMs = holdMs;
    this.reset();
  }

  reset() {
    this.pending = null;
    this.#newSegment();
  }

  #newSegment() {
    this.raw = '';        // いまの区切りで書き取られた文字
    this.text = '';       // カタカナをひらがなにそろえたもの
    this.start = 0;       // 話し始めの位置
    this.done = 0;        // ここまでは判定済み
    this.changedAt = 0;
  }

  /** 認識の途中結果・確定結果を渡す。 */
  push(transcript, isFinal, now) {
    this.raw = clean(transcript);
    const text = toHiragana(this.raw);
    if (text !== this.text) {
      if (!text.startsWith(this.text.slice(0, this.start))) this.start = 0;   // 前の部分が書き直された
      else if (this.text && text.startsWith(this.text)) {
        const gap = HALFWAY.test(this.text.slice(this.start)) ? this.heyGapMs : this.gapMs;
        if (now - this.changedAt >= gap) this.start = this.text.length;
      }
      this.text = text;
      this.changedAt = now;
    }
    this.#judge(now);
    if (isFinal) {
      const p = this.pending;
      if (p) {   // 続きの言葉は次の区切りに入る
        p.before = p.carried ? p.before + this.raw : this.raw.slice(p.end);
        p.carried = true;
      }
      this.#newSegment();
    }
  }

  /** from より後ろの合言葉の、終わる位置と、「ヘイ」がはっきりしているか。なければ null。 */
  #find(from) {
    const part = this.text.slice(from);
    const m = AT_START.exec(part) || ANYWHERE.exec(part);
    return m && { end: from + m.index + m[0].length, clear: CLEAR.test(m[0]) };
  }

  #judge(now) {
    const p = this.pending;
    if (p && p.carried) return;
    // 待つ間に「クロ人」が「クロード」に直ることがあるので、毎回探し直す
    const from = p ? p.from : Math.max(this.start, this.done);
    const found = this.#find(from);
    this.pending = found && { at: p ? p.at : now, from, ...found, before: '', carried: false };
  }

  /** 定期的に呼ぶ。合言葉と決まったら1回だけ true を返す。 */
  tick(now) {
    const p = this.pending;
    if (!p || now - p.at < this.holdMs) return false;
    const tail = p.carried ? p.before + this.raw : this.raw.slice(p.end);
    if (!p.clear && UNCLEAR.test(tail) && now - p.at < this.holdMs * 3) return false;
    this.pending = null;
    if (!p.carried) this.done = p.end;
    return p.clear || !TOPIC.test(tail);
  }
}
