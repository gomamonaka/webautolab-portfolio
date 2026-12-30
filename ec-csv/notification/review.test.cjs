'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const code = fs.readFileSync(path.join(__dirname, 'Review.gs'), 'utf8');
// 公開見本専用。CSV内の改行、引用符のエスケープは対象外。
const fixture = name => fs.readFileSync(path.join(__dirname, '..', name + '.csv'), 'utf8')
  .replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/)
  .map(line => line.match(/"[^"]*"|[^,]+|(?<=,)(?=,)/g).map(s => s.replace(/^"|"$/g, '')));
const demo = () => ['https:', '', 'hooks.slack.com', 'services', 'demo', 'only', 'mock'].join('/');
function mock() {
  const s = {rows:[], logs:[], calls:[], status:200, body:'ok', data:new Map(), locked:false};
  const sheet = {
    getLastColumn:()=>s.rows[0].length, getLastRow:()=>s.rows.length,
    getDataRange:()=>({ getValues:()=>s.rows, getFormulas:()=>[[s.formula || '']] })
  };
  const ctx = {
    console:{log:t=>s.logs.push(t)},
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:n=>n==='商品表' && sheet})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>s.data.get(k), setProperty:(k,v)=>s.data.set(k,v), deleteProperty:k=>s.data.delete(k)
    })},
    LockService:{getScriptLock:()=>({
      tryLock:()=>!s.locked && (s.locked=true), releaseLock:()=>{ s.locked=false; }
    })},
    UrlFetchApp:{fetch:(_,opt)=>{
      s.calls.push(opt);
      if(s.fail) throw Error('Simulated sensitive detail');
      return {getResponseCode:()=>s.status, getContentText:()=>s.body};
    }}
  };
  vm.runInNewContext(code, ctx);
  // 実演用の8行をそのままシートの入力に使う。
  s.rows = [Array.from(ctx.reviewLabels_()), ...ctx.sampleRows_().map(row => Array.from(row))];
  s.sample = ctx.previewSample();
  s.logs.length = 0;
  s.preview = ctx.previewReview;
  s.send = () => ctx.sendReview_(demo());
  s.invalid = () => ctx.sendReview_();
  return s;
}
test('公開CSV 8件＝候補3件＋要確認5件。プレビューは通信も保存もしない',()=>{
  const s=mock(), review=fixture('review').slice(1), ready=fixture('ready').slice(1);
  assert.deepEqual([s.rows.length-1,ready.length,review.length],[8,3,5]);
  const counts = new Map();
  review.forEach(row=>counts.set(row[5],(counts.get(row[5])||0)+1));
  const text = ['商品検品　要確認 5件', ...[...counts.keys()].sort().map(r=>'・'+r+'　'+counts.get(r)+'件')].join('\n');
  assert.equal(s.preview(),text);
  assert.equal(s.sample,text);
  assert.deepEqual(s.logs,[text]);
  assert.equal(s.calls.length+s.data.size,0);
});
test('集計以外の送信・保存なし。並べ替え、同じ理由の別商品、同時起動は再送なし',()=>{
  const s=mock(), text=s.preview();
  assert.equal(s.send(),'送信済み');
  const opt=s.calls[0];
  assert.deepEqual(JSON.parse(opt.payload),{text});
  assert.equal(opt.followRedirects,false);
  assert.equal(opt.method,'post');
  assert.deepEqual([...s.data],[['review.last',text]]);
  s.rows=[s.rows[0],...s.rows.slice(1).reverse()];
  s.rows[1][1]='+非公開';
  assert.equal(s.send(),'変更なし');
  s.locked=true;
  assert.equal(s.send(),'処理中');
  assert.equal(s.calls.length,1);
});
test('総件数が同じでも内訳の変更を通知。全件解消も一度だけ通知',()=>{
  const s=mock();
  s.send();
  s.rows[7][2]='';
  assert.equal(s.send(),'送信済み');
  assert.match(JSON.parse(s.calls[1].payload).text,/税込価格が空欄　2件/);
  s.rows=s.rows.slice(0,4);
  assert.equal(s.send(),'送信済み');
  assert.equal(JSON.parse(s.calls[2].payload).text,'商品検品　要確認 0件');
  assert.equal(s.send(),'変更なし');
});
test('複数理由は1行にまとめる。全角の品番、不可視文字も検知',()=>{
  const s=mock();
  s.rows=[s.rows[0],['01','A','100','0'],['０１','\u200B','0','-3']];
  const text=s.preview();
  for(const part of ['要確認 2件','品番が重複　2件','品名に制御・不可視文字あり　1件','税込価格が0円　1件']) assert.ok(text.includes(part));
});
test('宛先なし、見出し不正・変換済みの数値・数式・件数超過は送信前に停止',()=>{
  const s=mock();
  assert.throws(s.invalid,/通知先/);
  s.formula='=1'; assert.throws(s.send,/数式/); s.formula='';
  s.rows[1][0]=101; assert.throws(s.send,/文字列/);
  s.rows[1][0]='00101'; s.rows[0][0]='SKU'; assert.throws(s.send,/見出し/);
  s.rows.length=52; assert.throws(s.send,/50行/);
  assert.equal(s.calls.length+s.data.size,0);
  assert.equal(s.locked,false);
});
test('拒否時は成功扱いにせず、修正後に再試行可能',()=>{
  const s=mock(); s.status=429;
  assert.throws(s.send,/拒否/);
  assert.equal(s.data.size,0);
  s.status=200; assert.equal(s.send(),'送信済み');
});
test('通信例外・不明な応答・転送は詳細を伏せ、自動再送しない',()=>{
  for (const config of [{fail:true},{status:302},{body:'invalid'}]){
    const s=Object.assign(mock(),config);
    assert.throws(s.send,{message:'送信成否が不明です。通知先を確認してください。'});
    assert.throws(s.send,/前回/);
    assert.equal(s.calls.length,1);
    assert.deepEqual(s.logs,[]);
    assert.equal(s.locked,false);
    assert.deepEqual([...s.data.keys()],['review.pending']);
  }
});
