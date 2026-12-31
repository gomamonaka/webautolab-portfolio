const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const phrases = all('[data-en]').map(el => {
  const jp = [...el.childNodes].map(n => n.cloneNode(true));
  return en => en ? el.replaceChildren(el.dataset.en) : el.replaceChildren(...jp);
});
const times = all('[data-time]');
const query = new URLSearchParams(location.search);
let english = query.get('lang') === 'en';
let start = query.get('walk') === '14' ? 14 : 9;
const fmt = minutes => Math.floor(minutes/60) + ':' + String(minutes % 60).padStart(2,'0');
function schedule(animate = false) {
  const minutes = start * 60;
  times.forEach(b => b.setAttribute('aria-pressed',String(+b.dataset.time === start)));
  $('#meet').textContent = (english ? 'Check-in ' : '受付 ') + fmt(minutes-30)+'–'+fmt(minutes-15);
  $('#end').textContent = (english ? 'Ends at ' : '解散 ') + fmt(minutes+90);
  all('time').forEach((t,i) => {
    const time = fmt(minutes+[0,25,60][i]);
    t.dateTime = '2027-04-17T'+time.padStart(5,'0')+':00+09:00';
    t.textContent = time;
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches && t.animate) {
      t.animate([{opacity:.35,transform:'translateY(-5px)'},{opacity:1,transform:'translateY(0)'}],{duration:310,delay:i*75,easing:'ease-out'});
    }
  });
}
function localize(){
  document.documentElement.lang = english ? 'en':'ja';
  document.title = english ? 'Spring River Walk | River Notes' : '春の散歩会 ｜ 川辺の手帖';
  phrases.forEach(render=>render(english));
  $('#lang').lang = english ? 'ja':'en';
  $('#lang span').textContent = english ? '日本語':'English';
  $('.date').setAttribute('aria-label',english?'Saturday, 17 April 2027':'2027年4月17日 土曜日');
  $('.art img').alt = english ? $('.art img').dataset.alt : '朝日を映す川を渡る小さな舟';
  $('#times').setAttribute('aria-label',english?'Departure time':'出発時間');
  schedule();
}
function remember() {
  const url = new URL(location.href);
  if (english) url.searchParams.set('lang','en'); else url.searchParams.delete('lang');
  if (start===14) url.searchParams.set('walk','14'); else url.searchParams.delete('walk');
  history.replaceState(null,'',url);
}
times.forEach(button=>button.addEventListener('click',()=>{
  if (start===+button.dataset.time) return;
  start = +button.dataset.time;
  schedule(true);
  remember();
}));
$('#lang').addEventListener('click',()=>{
  english = !english;
  localize();
  remember();
});
localize();
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && $('.seal').animate){
  $('.seal').animate([{transform:'translateY(-9px) rotate(2deg)',opacity:0},{transform:'translateY(0) rotate(11deg)',opacity:1}],{duration:500,easing:'ease-out'});
}
