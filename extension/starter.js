// claude.ai を開いて音声ボタンを押し、会話が始まったことまで確かめる。
// browser の中身は background.js が用意し、テストでは偽物に差し替える。

const POLL_MS = 500, RETRY_PRESS_MS = 6000, MAX_PRESSES = 2;

/** 結果: started / already / unsure / login / no-button / mic-blocked / mic-waiting / not-started / closed */
export async function startVoiceChat(browser, { timeoutMs = 40000, micWaitMs = 60000 } = {}) {
  const session = await browser.hasSession();   // 会話中に始めると、今の会話を壊してしまう
  if (session !== false) return session ? 'already' : 'unsure';
  const tab = await browser.open();
  let presses = 0, pressedAt = 0, ready = 0, last = null;
  for (let now = 0; now < (presses && last && last.mic === 'prompt' ? micWaitMs : timeoutMs); now += POLL_MS) {
    const page = await browser.probe(tab);   // 読み込み中は null
    if (page === 'closed') return 'closed';
    if (page) {
      last = page;
      if (page.session && presses) return 'started';
      if (presses && page.mic === 'denied') return 'mic-blocked';
      const mayPress = presses === 0 || (presses < MAX_PRESSES && now - pressedAt >= RETRY_PRESS_MS && page.mic !== 'prompt');
      // 画面の切り替え中に押さないよう、2回続けて見えてから押す
      ready = page.path === '/new' && page.button ? ready + 1 : 0;
      if (mayPress && ready >= 2 && await browser.press(tab)) {
        presses++;
        pressedAt = now;
        ready = 0;
      }
    } else {
      ready = 0;
    }
    await browser.sleep(POLL_MS);
  }
  if (presses) return last.mic === 'prompt' ? 'mic-waiting' : 'not-started';
  return last && last.path.startsWith('/login') ? 'login' : 'no-button';
}
