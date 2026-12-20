import { isFine, STATUS } from './messages.js';
import { installLocalSpeech, localSpeechStatus, openMicrophone } from './recognizer.js';

const $ = id => document.getElementById(id);
const say = (text, bad = false) => { $('progress').textContent = text; $('progress').classList.toggle('bad', bad); };

async function show() {
  const { enabled = false, consent = false, sound = true } = await chrome.storage.local.get();
  const { state = 'starting', detail = '' } = await chrome.storage.session.get();
  $('begin').hidden = consent && state !== 'mic-denied' && state !== 'no-language';
  $('enabled').disabled = $('mic').disabled = $('test').disabled = !consent;
  $('enabled').checked = enabled;
  $('sound').checked = sound;
  $('state').textContent = enabled ? STATUS[state] + (state === 'listening' && detail ? `(${detail})` : '') : '';
  $('state').classList.toggle('bad', enabled && !isFine(state));
}

async function listMicrophones() {
  const { deviceId = '', consent = false } = await chrome.storage.local.get();
  if (!consent) return;
  const mics = (await navigator.mediaDevices.enumerateDevices())
    .filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  $('mic').replaceChildren(new Option('Chromeの既定のマイク', ''), ...mics.map(d => new Option(d.label || '名前のないマイク', d.deviceId)));
  if (deviceId && !mics.some(d => d.deviceId === deviceId)) $('mic').add(new Option('(つながっていないマイク)', deviceId));
  $('mic').value = deviceId;
}

$('begin').onclick = async () => {
  $('begin').disabled = true;
  try {
    const status = await localSpeechStatus();
    if (status === 'unavailable') { say('このPCのChromeでは、PC内での日本語の聞き取りが使えません。Chromeを最新版にしてください。', true); return; }
    if (status !== 'available') {
      say('日本語の認識データを入れています(約60MB)…');
      if (!await installLocalSpeech()) { say('認識データを入れられませんでした。通信を確かめて、もう一度試してください。', true); return; }
    }
    say('マイクの許可を待っています…');
    (await openMicrophone('')).getTracks().forEach(t => t.stop());
    await chrome.storage.local.set({ consent: true, enabled: true });
    chrome.runtime.sendMessage({ type: 'restart' }).catch(() => {});
    await listMicrophones();
    say('準備ができました。「ヘイ、クロード」と言ってみてください。');
  } catch (e) {
    say(e.name === 'NotAllowedError' ? 'マイクの使用が許可されませんでした。アドレスバー左のアイコンから許可して、もう一度押してください。'
      : e.name === 'NotFoundError' ? 'マイクが見つかりません。つないでから、もう一度押してください。'
      : '準備に失敗しました: ' + e.message, true);
  } finally {
    $('begin').disabled = false;
  }
};

$('enabled').onchange = e => chrome.storage.local.set({ enabled: e.target.checked });
$('sound').onchange = e => chrome.storage.local.set({ sound: e.target.checked });
$('mic').onchange = e => chrome.storage.local.set({ deviceId: e.target.value });

$('test').onclick = async () => {
  $('test').disabled = true;
  let stream, ctx;
  try {
    stream = await openMicrophone($('mic').value);
    ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    $('level').hidden = false;
    for (const end = Date.now() + 8000; Date.now() < end;) {
      analyser.getFloatTimeDomainData(samples);
      $('level').value = Math.min(1, 4 * Math.max(...samples.map(Math.abs)));
      await new Promise(r => setTimeout(r, 50));
    }
  } catch (e) {
    say('マイクを使えませんでした: ' + e.message, true);
  } finally {
    stream?.getTracks().forEach(t => t.stop());
    ctx?.close();
    $('level').hidden = true;
    $('test').disabled = false;
  }
};

navigator.mediaDevices.addEventListener('devicechange', listMicrophones);
chrome.storage.onChanged.addListener(show);
show();
listMicrophones();
