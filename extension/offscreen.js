// 画面に出ないページで、マイクの音を聞いて合言葉を待つ。書き取った文字は保存も送信もしない。
import { WakeDetector } from './wake.js';
import { createRecognizer, feed, localSpeechStatus, openMicrophone } from './recognizer.js';

const RENEW_MS = 60 * 60 * 1000;   // 認識結果がたまり続けないよう、ときどき始め直す
const OPEN_LIMIT_MS = 30 * 1000;        // マイクが開かなければやり直すまでの時間
const START_LIMIT_MS = 10 * 1000;       // 聞き取りが始まらなければやり直すまでの時間
const LOUD_LEVEL = 0.03, LOUD_TICKS = 30, LOUD_TICKS_MAX = 600;   // 音があるのに認識が動かないとみなす大きさと回数(1回0.1秒)
const SILENT_LIMIT_MS = 10 * 60 * 1000;  // 何も聞こえない状態が続いたら、固まっていないとも限らないので始め直す
const detector = new WakeDetector();
let stream = null, recognizer = null, generation = 0, retryMs = 1000, retryTimer = 0, deadline = Infinity;
let meter = null, loudLimit = LOUD_TICKS;

const send = message => chrome.runtime.sendMessage(message).catch(() => {});
const report = (state, detail = '') => send({ type: 'status', state, detail });

function stop() {
  generation++;
  clearTimeout(retryTimer);
  deadline = Infinity;
  closeMeter();
  if (recognizer) { recognizer.onend = recognizer.onerror = recognizer.onresult = recognizer.onaudiostart = null; recognizer.abort(); }
  if (stream) stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
  recognizer = stream = null;
  detector.reset();
}

function retry(state, detail) {
  stop();
  report(state, detail);
  retryTimer = setTimeout(start, retryMs);
  retryMs = Math.min(retryMs * 2, 30000);
}

async function start() {
  stop();
  const mine = generation;
  deadline = Date.now() + OPEN_LIMIT_MS;
  try {
    if (await localSpeechStatus() !== 'available') { if (mine === generation) retry('no-language'); return; }
    const { deviceId } = await chrome.runtime.sendMessage({ type: 'config' });
    let opened;
    try { opened = await openMicrophone(deviceId); }
    catch (e) {
      if (!deviceId || e.name !== 'OverconstrainedError') throw e;
      opened = await openMicrophone('');   // 選んだマイクが外されている
    }
    if (mine !== generation) { opened.getTracks().forEach(t => t.stop()); return; }
    stream = opened;
    stream.getTracks()[0].onended = () => retry('mic-lost');
    openMeter();
    listen(mine);
  } catch (e) {
    if (mine === generation) retry(e.name === 'NotAllowedError' ? 'mic-denied' : e.name === 'NotFoundError' ? 'mic-missing' : 'error', e.name);
  }
}

// まれに、認識が終了もエラーも知らせずに止まることがある。マイクに音が入っているのに書き取りが進まないことで見つける。
function openMeter() {
  // 音は鳴らさず、細かい間隔も要らないので、負荷の小さい設定にする
  const ctx = new AudioContext({ sinkId: { type: 'none' }, latencyHint: 'playback', sampleRate: 8000 });
  const analyser = new AnalyserNode(ctx, { fftSize: 1024 });
  ctx.createMediaStreamSource(stream).connect(analyser);
  meter = { ctx, analyser, samples: new Float32Array(analyser.fftSize), loud: 0 };
}

function closeMeter() {
  if (meter) meter.ctx.close();
  meter = null;
}

/** 書き取りが進んだ。 */
function works() {
  if (meter) meter.loud = 0;
  loudLimit = LOUD_TICKS;
}

function isDeaf() {
  if (!meter) return false;
  meter.analyser.getFloatTimeDomainData(meter.samples);
  if (meter.samples.some(v => Math.abs(v) > LOUD_LEVEL)) meter.loud++;
  if (meter.loud < loudLimit) return false;
  loudLimit = Math.min(loudLimit * 2, LOUD_TICKS_MAX);   // 声ではない騒音が続く場所で、始め直してばかりにならないように
  return true;
}

function listen(mine) {
  const track = stream.getTracks()[0];
  const r = recognizer = createRecognizer();
  let startedAt = 0, failure = '';
  deadline = Date.now() + START_LIMIT_MS;
  r.onstart = () => { startedAt = Date.now(); };
  // 「開始」のあと、音の取り込みが始まらないことがまれにある。取り込みが始まって初めて、待ち受けていると知らせる
  r.onaudiostart = () => { deadline = Date.now() + SILENT_LIMIT_MS; report('listening', track.label); };
  r.onresult = e => {
    retryMs = 1000;
    deadline = Date.now() + SILENT_LIMIT_MS;
    works();
    feed(detector, e, Date.now());
    if (e.results[e.results.length - 1].isFinal && Date.now() - startedAt > RENEW_MS) r.stop();
  };
  r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') failure = e.error; };
  r.onend = () => {
    if (mine !== generation) return;
    // 無音が続くと認識が終わることがある。すぐ終わるときは間隔をあけてやり直す
    if (failure || Date.now() - startedAt < 1000) retry('error', failure || 'ended');
    else listen(mine);
  };
  r.start(track);
}

function beep() {
  const ctx = new AudioContext();
  const gain = new GainNode(ctx, { gain: 0.08 });
  gain.connect(ctx.destination);
  [[660, 0], [880, 0.12]].forEach(([frequency, at]) => {
    const o = new OscillatorNode(ctx, { frequency });
    o.connect(gain);
    o.start(ctx.currentTime + at);
    o.stop(ctx.currentTime + at + 0.1);
  });
  setTimeout(() => ctx.close(), 600);
}

setInterval(() => {
  if (detector.tick(Date.now())) send({ type: 'wake' });
  if (Date.now() > deadline || isDeaf()) start();
}, 100);

// 既定のマイクが変わったときも開き直す。続けて何度も届くので、落ち着いてから1回だけ
let deviceTimer = 0;
navigator.mediaDevices.addEventListener('devicechange', () => {
  clearTimeout(deviceTimer);
  deviceTimer = setTimeout(() => { retryMs = 1000; start(); }, 1500);
});

chrome.runtime.onMessage.addListener(message => {
  if (message.type === 'beep') beep();
  if (message.type === 'restart') { retryMs = 1000; start(); }
});

start();
