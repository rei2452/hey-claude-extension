// 画面に出す文言
export const STATUS = {
  starting: '準備しています…',
  listening: '「ヘイ、クロード」を待っています',
  'no-language': '日本語の認識データがありません。設定画面で入れてください',
  'mic-denied': 'マイクの使用が許可されていません。設定画面で許可してください',
  'mic-missing': 'マイクが見つかりません',
  'mic-lost': 'マイクにつなぎ直しています…',
  error: '聞き取りが止まったので、やり直しています…',
};
export const RESULT = {
  started: '音声チャットを始めました',
  already: 'すでに音声チャット中なので、何もしませんでした',
  unsure: '開いている claude.ai のタブが応答せず、音声チャット中か分からないので中止しました。もう一度試してください',
  login: 'claude.ai にログインしてから、もう一度試してください',
  'no-button': '音声ボタンが見つかりませんでした。claude.ai の画面が変わった可能性があります',
  'mic-blocked': 'claude.ai にマイクの使用が許可されていません。アドレスバー左のアイコンから許可してください',
  'mic-waiting': 'claude.ai のマイクの許可を待っていましたが、時間切れになりました',
  'not-started': '音声ボタンは押しましたが、会話が始まりませんでした',
  closed: 'タブが閉じられたので中止しました',
  failed: 'うまく始められませんでした',
};
/** 利用者の対応が必要ない状態 */
export const isFine = state => state === 'listening' || state === 'starting';
export const isSuccess = result => result === 'started' || result === 'already' || result === 'closed';
