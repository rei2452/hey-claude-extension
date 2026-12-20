// Chrome内蔵の音声認識を、PC内だけで動かす設定で使う。外部のサーバーで認識する方式には切り替えない。
export const LANG = 'ja-JP';
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const LOCAL = { langs: [LANG], processLocally: true };

/** 'available' | 'downloadable' | 'downloading' | 'unavailable' */
export async function localSpeechStatus() {
  if (!Recognition || !Recognition.available || !('processLocally' in Recognition.prototype)) return 'unavailable';
  return Recognition.available(LOCAL);
}

export function installLocalSpeech() { return Recognition.install(LOCAL); }

export function createRecognizer() {
  const r = new Recognition();
  r.lang = LANG;
  r.processLocally = true;
  r.continuous = true;
  r.interimResults = true;
  return r;
}

/** 認識結果のイベントを detector に渡す。 */
export function feed(detector, event, now) {
  for (let i = event.resultIndex; i < event.results.length; i++) {
    const r = event.results[i];
    detector.push(r[0].transcript, r.isFinal, now);
  }
}

/** マイクを開く。autoGainControl を切らないと、ChromeがWindowsのマイク音量を変えることがある。 */
export function openMicrophone(deviceId) {
  return navigator.mediaDevices.getUserMedia({ audio: {
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    autoGainControl: false, echoCancellation: true, noiseSuppression: true } });
}
