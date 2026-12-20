import { isFine, isSuccess } from './messages.js';
import { pressVoiceButton, probePage } from './page.js';
import { startVoiceChat } from './starter.js';

const NEW_CHAT = 'https://claude.ai/new';
const DEFAULTS = { enabled: false, deviceId: '', sound: true };

const settings = () => chrome.storage.local.get(DEFAULTS);
const setState = values => chrome.storage.session.set(values).then(showBadge);

async function showBadge() {
  const { enabled } = await settings();
  const { state = 'starting', result = 'started', seen = false } = await chrome.storage.session.get();
  // 始められなかったことは、待ち受けがオフでも、ポップアップで見るまで知らせる
  const problem = (enabled && !isFine(state)) || (!isSuccess(result) && !seen);
  await chrome.action.setBadgeBackgroundColor({ color: problem ? '#b3261e' : '#5f6368' });
  await chrome.action.setBadgeText({ text: problem ? '!' : enabled ? '' : 'OFF' });
}

// ---- 待ち受けページ ----

let working = Promise.resolve();
/** 設定に合わせて待ち受けページを作る・閉じる。同時に2つ作らないよう順番に行う。 */
function syncListener() {
  working = working.then(async () => {
    const { enabled } = await settings();
    const exists = await chrome.offscreen.hasDocument();
    if (enabled && !exists) {
      await setState({ state: 'starting', detail: '' });
      await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['USER_MEDIA', 'AUDIO_PLAYBACK'],
        justification: '合言葉「ヘイ、クロード」をマイクで待ち受け、聞き取ったら音で知らせるため' });
    } else if (!enabled && exists) {
      await chrome.offscreen.closeDocument();
    }
    await showBadge();
  }).catch(e => console.error('待ち受けの準備に失敗しました', e));
  return working;
}

// ---- 音声チャットの開始 ----

async function run(tabId, func) {
  try { return (await chrome.scripting.executeScript({ target: { tabId }, func, injectImmediately: true }))[0].result; }
  catch { return null; }   // 読み込み前・エラー画面・別のサイトに移動した
}

const browser = {
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  /** 会話中なら true、会話していなければ false、応答しないタブがあって分からなければ null。 */
  async hasSession() {
    // 休止中のタブ(discarded・frozen)はマイクを使えないので、会話中ではない
    const tabs = (await chrome.tabs.query({ url: 'https://claude.ai/*', discarded: false })).filter(t => !t.frozen);
    const silent = browser.sleep(10000).then(() => 'silent');
    const pages = await Promise.all(tabs.map(t => Promise.race([run(t.id, probePage), silent])));
    if (pages.some(p => p && p.session)) return true;
    return pages.includes('silent') ? null : false;
  },
  async open() {
    const { sound } = await settings();
    if (sound) chrome.runtime.sendMessage({ type: 'beep' }).catch(() => {});   // 会話中には鳴らさない
    const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
    if (!windows.length) return (await chrome.windows.create({ url: NEW_CHAT, focused: true })).tabs[0].id;
    const tab = await chrome.tabs.create({ url: NEW_CHAT, active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return tab.id;
  },
  async probe(tabId) {
    try { await chrome.tabs.get(tabId); } catch { return 'closed'; }
    const page = await run(tabId, probePage);
    return page && page.host === 'claude.ai' ? page : null;
  },
  press: tabId => run(tabId, pressVoiceButton),
};

let starting = false;
async function start() {
  if (starting) return;
  starting = true;
  try {
    await setState({ result: await startVoiceChat(browser), seen: false });
  } catch (e) {
    console.error('音声チャットを始められませんでした', e);
    await setState({ result: 'failed', seen: false });
  } finally {
    starting = false;
  }
}

// ---- きっかけ ----

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: 'setup.html' });
});
chrome.runtime.onStartup.addListener(() => {});   // Chromeの起動時にこのファイルを読み込ませる
chrome.alarms.onAlarm.addListener(syncListener);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.deviceId) chrome.runtime.sendMessage({ type: 'restart' }).catch(() => {});
  if (changes.enabled) syncListener();
});
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  switch (message.type) {
    case 'config': settings().then(reply); return true;
    case 'status': setState({ state: message.state, detail: message.detail }); break;
    case 'seen': setState({ seen: true }); break;
    case 'wake': case 'start': start(); break;
  }
});

chrome.alarms.get('check').then(a => { if (!a) chrome.alarms.create('check', { periodInMinutes: 1 }); });
syncListener();
