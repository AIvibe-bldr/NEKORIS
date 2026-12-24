// 説明を読むだけなら WebGL の初期化もモデルの展開も不要。
import { isTouch, audio, expandScreen } from './device.js?p=1';

const $ = id => document.getElementById(id);
if (isTouch) document.body.classList.add('touch');
const button = $('oBtn');
const HELP = `<p>ネズミをくわえて、🏠 の寝床まで運ぼう。<br>人とイヌに見つからないように！</p><ul>
<li>🐭 ネズミに触れるとくわえる。3匹まで。1匹なら100点、2匹まとめて400点、3匹まとめて900点！</li>
<li>⚠️ くわえている間は少し遅く、ネズミが鳴いてイヌが寄ってくる。捕まると全部逃げられる</li>
<li>👁️ 見られていると「？」と目のゲージがたまり、いっぱいで追いかけてくる。物かげに入るか、ゆっくり歩こう</li>
<li>🏺 光るボタン${isTouch ? '' : ' / <kbd>F</kbd>'}でいたずら。花瓶やなべを落とす、テレビをつけるなど。音のした部屋へ人が見に行くので、おとりにもなる</li>
<li>🍳 人は決まった順番で暮らしている。料理やテレビに夢中なときがチャンス</li>
<li>💨 追ってくるイヌを間一髪でかわすと、スローになってスタミナが回復する</li>
<li>🗺️ ネズミが地図に映るのは、鳴いた直後と、見えているときだけ</li>
<li>🕹️ 移動：${isTouch ? '画面左をドラッグ（少しだけ倒すとゆっくり歩く）' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 矢印キー'}</li>
<li>⤴️ ジャンプ：${isTouch ? 'ジャンプボタン' : '<kbd>Space</kbd>'}　💨 ダッシュ：${isTouch ? 'ダッシュボタン長押し' : '<kbd>Shift</kbd>'}　🎥 視点：${isTouch ? '画面右をドラッグ' : 'ドラッグ'}</li>
<li>🐕 家具の上ならイヌは届かない。🧍 人は腰の高さまで手が届くので、棚の上かキャットタワーへ</li></ul>`;
$('oBody').innerHTML = '<p>くわえて、隠れて、寝床まで運べ！</p>';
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
      const module = await import('./main.js?p=1');
      await module.prepare(progress => {
        button.textContent = '読み込み中… ' + Math.round(progress * 100) + '%';
      });
      game = module;
      button.textContent = 'スタート';
    } catch (error) {
      console.error(error);
      $('oBody').innerHTML = '<p class="load-error">読み込めませんでした。Safariで開き直すか、軽量版をお試しください。</p>';
      button.textContent = '軽量版を開く';
      button.onclick = () => location.replace('?p=1&lite=1');
      return;
    } finally {
      button.disabled = false;
    }
    // 読み込み中に説明を開いた場合は、読み終わるまでゲームを開始しない。
    if (!$('info').hidden || document.hidden) return;
  }
  game.start();
};
