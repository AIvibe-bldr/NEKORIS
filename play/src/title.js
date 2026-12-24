// 説明を読むだけなら WebGL の初期化もモデルの展開も不要。
import { isTouch, audio, expandScreen } from './device.js?v=15';

const $ = id => document.getElementById(id);
if (isTouch) document.body.classList.add('touch');
const button = $('oBtn');
const HELP = `<p>おうちの中でネズミをぜんぶつかまえよう。<br>イヌと人に見つかったら、すばやく逃げて！</p><ul>
<li>🗺️ 黄色の矢印が自分、白い耳つきの印がネズミ。右上のマップを${isTouch ? 'タップ' : 'クリックするか <kbd>M</kbd> を押す'}と、一時停止して拡大できるよ</li>
<li>🕹️ 移動：${isTouch ? '画面左をドラッグ' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 矢印キー'}</li>
<li>⤴️ ジャンプ：${isTouch ? 'ジャンプボタン' : '<kbd>Space</kbd>'}　💨 ダッシュ：${isTouch ? 'ダッシュボタン長押し' : '<kbd>Shift</kbd>'}</li>
<li>🎥 視点：${isTouch ? '画面右かダッシュボタンを上下左右にドラッグ' : 'ドラッグ、左右は <kbd>Q</kbd>・<kbd>E</kbd>、上下は <kbd>I</kbd>・<kbd>K</kbd>、距離はホイール'}。指を離しても向きはそのまま</li>
<li>👁 右上の目のボタン${isTouch ? '' : ' または <kbd>V</kbd>'}で猫目線と後ろからの視点を切り替えられるよ</li>
<li>🎯 右上の照準ボタン${isTouch ? '' : ' または <kbd>R</kbd>'}で猫の後ろに戻るよ。一時停止中に視点の感度と距離を調整できるよ</li>
<li>🐕 家具の上に登ればイヌは届かないよ。吠えるのをやめるまで待とう</li>
<li>🧍 人は腰の高さまで手を伸ばすよ。テーブルやキッチン台より高い棚に逃げよう</li>
<li>🫳 テーブルの下でも人はしゃがんで手を伸ばすよ。捕まる前に反対側へ！</li>
<li>🙈 壁や家具のかげに隠れれば、イヌにも人にも見つからない</li>
<li>🐭 ベッドやソファの下に逃げ込んだネズミは、出てくるまで手が出せない</li></ul>`;
$('oBody').innerHTML = '<p>おうちのネズミをぜんぶつかまえよう！</p>';
$('instructions').innerHTML = HELP;
function guide(open) {
  $('guide').setAttribute('aria-expanded', String(open));
  $('info').hidden = !open;
  $('overlay').classList.toggle('reading', open);
  $('panel').scrollTop = 0;
  $(open ? 'back' : 'guide').focus({ preventScroll: true });
}
$('guide').onclick = () => guide(true);
$('back').onclick = () => guide(false);
if (new URLSearchParams(location.search).has('guide')) guide(true);

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('info').hidden) guide(false);
  if (event.key === 'Enter' && !$('overlay').classList.contains('reading') &&
      $('overlay').classList.contains('home') && event.target === document.body) button.click();
});

let game;
button.onclick = async () => {
  expandScreen();
  audio();
  if (!game) {
    button.disabled = true;
    button.textContent = '読み込み中… 0%';
    try {
      const module = await import('./main.js?v=15');
      await module.prepare(progress => {
        button.textContent = '読み込み中… ' + Math.round(progress * 100) + '%';
      });
      game = module;
      button.textContent = 'スタート';
    } catch (error) {
      console.error(error);
      $('oBody').innerHTML = '<p class="load-error">読み込めませんでした。Safariで開き直すか、軽量版をお試しください。</p>';
      button.textContent = '軽量版を開く';
      button.onclick = () => location.replace('?v=15&lite=1');
      return;
    } finally {
      button.disabled = false;
    }
    // 読み込み中に説明を開いた場合は、読み終わるまでゲームを開始しない。
    if (!$('info').hidden || document.hidden) return;
  }
  game.start();
};

if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor?.isNativePlatform()) navigator.serviceWorker.register('./service-worker.js').catch(() => {});
