/** @OnlyCurrentDoc */
// 自主制作見本。公開する入口はプレビューのみ。書き込み・外部送信は行わない。
function sampleRows_() {
  return [
    ['00101', '木製ペントレー', '2,400', '12'],
    ['00102', '真鍮クリップ', '1,200', '0'],
    ['00103', ' 便箋セット（白） ', '680', '24'],
    ['00104', '一筆箋（青）', '450', '8'],
    ['00104', '一筆箋（緑）', '450', '6'],
    ['00105', '封筒セット', '', '10'],
    ['00106', '卓上カレンダー', '0', '5'],
    ['00107', '+限定色ノート', '950', '9']
  ];
}

function previewSample() {
  const text = inspectRows_(sampleRows_(), reviewLabels_());
  console.log(text);
  return text;
}

function reviewLabels_() {
  return ['品番', '品名', '税込価格', '在庫数'];
}

function previewReview() {
  const text = readReview_();
  console.log(text);
  return text;
}

function readReview_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('商品表');
  if (!sheet || sheet.getLastColumn() !== 4 ||
      sheet.getLastRow() < 2 || sheet.getLastRow() > 51) {
    throw new Error('「商品表」に見出し4列と1〜50行の明細が必要です。');
  }
  const range = sheet.getDataRange();
  if (range.getFormulas().some(row => row.some(Boolean))) {
    throw new Error('数式を含むため中断しました。元のCSVを文字列として読み込んでください。');
  }
  const [header, ...rows] = range.getValues();
  const labels = reviewLabels_();
  if (!labels.every((label, i) => header[i] === label) ||
      rows.some(row => row.some(value => typeof value !== 'string'))) {
    throw new Error('見出しの順序と、全列が文字列であることをご確認ください。');
  }
  return inspectRows_(rows, labels);
}

function inspectRows_(rows, labels) {
  const hidden = /[\p{Cc}\p{Cf}\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u2800\u3164\uFE00-\uFE0F\uFFA0\u{E0100}-\u{E01EF}]/u;
  const visible = value => Array.from(value).filter(c => !hidden.test(c)).join('');
  const key = value => visible(value).normalize('NFKC').trim();
  const keys = rows.map(row => key(row[0]));
  const freq = new Map();
  keys.forEach(id => freq.set(id, (freq.get(id) || 0) + 1));

  // ラベルは固定。セル値や例外の内容を通知に転記しない。
  const counts = new Map();
  let total = 0;
  rows.forEach((row, i) => {
    const reasons = [];
    const [sku, name, price, stock] = row;
    const id = keys[i];
    if (!id) reasons.push('品番が空欄');
    else if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(sku)) reasons.push('品番の形式');
    else if (/^\d{16,}$/.test(sku)) reasons.push('数字のみの品番が16桁以上');
    if (id && freq.get(id) > 1) reasons.push('品番が重複');
    if (!/[^\s\p{M}]/u.test(key(name))) reasons.push('品名が空欄');
    row.forEach((value, j) => {
      if (/^[=+@-]/.test(visible(value.normalize('NFKC')).trim())) {
        reasons.push(labels[j] + 'が数式開始記号で始まる');
      }
      if (hidden.test(value)) reasons.push(labels[j] + 'に制御・不可視文字あり');
    });
    const yen = price.trim();
    const digits = yen.replace(/,/g, '');
    if (!yen) reasons.push('税込価格が空欄');
    else if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(yen)) reasons.push('税込価格の形式');
    else if (/^0+$/.test(digits)) reasons.push('税込価格が0円');
    else if (digits.length > 15) reasons.push('税込価格が16桁以上');
    if (!/^\d+$/.test(stock.trim())) reasons.push('在庫数は0以上の整数が必要');
    else if (stock.trim().length > 15) reasons.push('在庫数が16桁以上');
    if (reasons.length) total++;
    reasons.forEach(r => counts.set(r, (counts.get(r) || 0) + 1));
  });

  // 行順だけ変わったときに再通知しないよう、表示順を固定する。
  const lines = Array.from(counts.keys()).sort().map(r => '・' + r + '　' + counts.get(r) + '件');
  return ['商品検品　要確認 ' + total + '件', ...lines].join('\n');
}

// 別途承認した連携処理からのみ呼ぶ。引数なしの実行では送信しない。
function sendReview_(endpoint) {
  if (typeof endpoint !== 'string' ||
      !/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(endpoint)) {
    throw new Error('通知先が未指定または不正です。');
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return '処理中';
  try {
    const state = PropertiesService.getScriptProperties();
    const text = readReview_();
    const last = 'review.last';
    const pending = 'review.pending';
    if (state.getProperty(pending)) throw new Error('前回の送信結果を確認してください。');
    if (state.getProperty(last) === text) return '変更なし';
    // タイムアウトや途中停止は送信成否が不明。自動再送を止める。
    state.setProperty(pending, text);
    let status, ok;
    try {
      const response = UrlFetchApp.fetch(endpoint, {
        method: 'post', contentType: 'application/json',
        payload: JSON.stringify({text}), followRedirects: false, muteHttpExceptions: true
      });
      status = response.getResponseCode();
      ok = status === 200 && response.getContentText().trim() === 'ok';
    } catch (_) {
      throw new Error('送信成否が不明です。通知先を確認してください。');
    }
    if (!ok) {
      if ([400, 403, 404, 410, 429].includes(status)) {
        state.deleteProperty(pending);
        throw new Error('通知が拒否されました。設定や実行間隔を確認してください。');
      }
      throw new Error('送信成否が不明です。通知先を確認してください。');
    }
    state.setProperty(last, text);
    state.deleteProperty(pending);
    return '送信済み';
  } finally {
    lock.releaseLock();
  }
}
