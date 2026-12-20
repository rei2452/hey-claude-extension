import { isFine, isSuccess, RESULT, STATUS } from './messages.js';

const $ = id => document.getElementById(id);

async function show() {
  const { enabled = false } = await chrome.storage.local.get();
  const { state = 'starting', detail = '', result, seen } = await chrome.storage.session.get();
  $('enabled').checked = enabled;
  $('state').textContent = !enabled ? '待ち受けは止まっています' : STATUS[state] + (state === 'listening' && detail ? `\n(${detail})` : '');
  $('state').classList.toggle('bad', enabled && !isFine(state));
  $('result').hidden = !result;
  $('result').textContent = result ? '前回: ' + RESULT[result] : '';
  $('result').classList.toggle('bad', !!result && !isSuccess(result));
  // 失敗の理由を見たので、アイコンの「!」を消す
  if (result && !isSuccess(result) && !seen) chrome.runtime.sendMessage({ type: 'seen' });
}

$('enabled').onchange = async e => {
  const { consent = false } = await chrome.storage.local.get();
  if (e.target.checked && !consent) { e.target.checked = false; chrome.runtime.openOptionsPage(); return; }   // 先に説明と許可が必要
  chrome.storage.local.set({ enabled: e.target.checked });
};
$('start').onclick = () => { chrome.runtime.sendMessage({ type: 'start' }); window.close(); };
$('setup').onclick = () => chrome.runtime.openOptionsPage();
chrome.storage.onChanged.addListener(show);
show();
