// claude.ai のページの中で実行する関数。ページに注入されるので、外の変数は使えない。

/** ページの状態を読むだけで、何も変えない。 */
export async function probePage() {
  const visible = e => !!e && e.checkVisibility();
  const button = document.querySelector('button[data-testid="voice-mode-button"]');
  let mic = 'unknown';
  try { mic = (await navigator.permissions.query({ name: 'microphone' })).state; } catch { /* 調べられなくても続ける */ }
  return {
    host: location.host,
    path: location.pathname,
    button: visible(button) && !button.disabled,
    session: [...document.querySelectorAll('[data-call-controls] button')].some(visible),
    mic,
  };
}

/** 新しいチャットの画面にいるときだけ、音声ボタンを押す。 */
export function pressVoiceButton() {
  const button = document.querySelector('button[data-testid="voice-mode-button"]');
  if (location.host !== 'claude.ai' || location.pathname !== '/new' || !button || button.disabled || !button.checkVisibility()) return false;
  button.click();
  return true;
}
