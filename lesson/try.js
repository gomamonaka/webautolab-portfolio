'use strict';
const $ = id => document.getElementById(id);
const feedback = [
  'アの質量はＸと同じ54 gです。体積も同じでしょうか。アの密度は 54 ÷ 30 ＝ 1.8（g/cm³）です。',
  '正解です。イはＸの半分の質量で、体積もちょうど半分です。どちらの密度も 2.7 g/cm³ です。',
  'ウは体積がＸと同じ20 cm³です。同じ体積でも、質量には10 gの差があります。',
  'エの密度は 0.9 g/cm³ です。Ｘの質量を60で割っていませんか。初めの水の体積を引いてみましょう。'
];
function selectButton(button) {
  for (const option of button.parentElement.children) {
    option.setAttribute('aria-pressed', String(option === button));
  }
}
for(const option of document.querySelectorAll('[data-index]')) {
  option.addEventListener('click', () => {
    selectButton(option);
    $('hint').textContent = feedback[Number(option.dataset.index)];
  });
}
for(const button of document.querySelectorAll('[data-time]')) {
  button.addEventListener('click', () => {
    selectButton(button);
    const m = Number(button.dataset.time), a = 80*m, b = 1400-60*m;
    const d = Math.abs(b-a), scale = 392/1400, px = x => 29 + scale*x;
    $('minute').textContent = m+'分後';
    $('phase').textContent = a===b?'すれ違う瞬間':a<b?'すれ違う前':'すれ違った後';
    $('sis').setAttribute('transform','translate('+px(a)+' 0)');
    $('bro').setAttribute('transform','translate('+px(b)+' 0)');
    $('sis').querySelector('text').setAttribute('x',d?0:-19);
    $('bro').querySelector('text').setAttribute('x',d?0:19);
    $('bro').querySelector('rect').setAttribute('visibility',d?'visible':'hidden');
    $('gap').setAttribute('transform','translate('+px(Math.min(a,b))+' 0)');
    $('gap').querySelector('path').setAttribute('visibility',d?'visible':'hidden');
    $('dist').setAttribute('x',String(d*scale/2));
    $('dist').textContent=d+' m';
    $('timeTitle').textContent = $('pos').textContent = '駅から姉は'+a+' m、弟は'+b+' m。差は'+d+' mです。';
  });
}
