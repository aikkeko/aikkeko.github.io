'use strict';
// Technical scores use measured properties. Editorial ratings are the visual
// review of this release. Never silently mark an unreviewed edition as seen.
const fs = require('node:fs');
const path = require('node:path');
const { escapeHTML } = require('hexo-util');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'artifacts/visual-regression/review');
const read = file => JSON.parse(fs.readFileSync(path.join(out, file), 'utf8'));
const rows = read('final/measurements.json');
const first = fs.existsSync(path.join(out, 'first/measurements.json')) ? read('first/measurements.json') : [];
const release = require('../site-version.json');
const review = require('./page-review.json');
// Keep the very first review for historical context. Compare with the
// previous release using its archived scores, including its own visual review.
const archive = fs.readdirSync(out).filter(name => /^reports-\d{4}\.\d\d\.\d\d-\d\d$/.test(name) &&
  name < 'reports-' + release.version && fs.existsSync(path.join(out, name, 'scores.json'))).sort().pop();
const previous = new Map((archive ? read(archive + '/scores.json') : []).map(row => [row.page, row]));
const shots = new Map(first.map(row => [row.page, row]));
const perf = fs.existsSync(path.join(out, 'performance.json')) ? read('performance.json') : null;

// Audit results and editorial scores are deliberately separate. A clean
// layout test cannot judge the quality of a text excerpt or composition.
function acceptance(row) {
  const views = [row[390], row[1440]];
  const checks = {
    '标题和主体可见': v => v.titleVisible && v.contents,
    '无横向溢出': v => !v.horizontal,
    '导航与跳读入口': v => v.nav && v.focus && v.pagination && (v.type !== '资源' || v.resourceLinks > 0),
    '主要控件高度至少 44px': v => v.minTarget >= 44,
    '页脚链接未被遮挡': v => v.footer,
    '正文排版与章节目录': v => v.reading && v.typeConsistent && v.metadata && (v.chapters < 2 || v.toc) &&
      (v.type !== '文章' || (v.lead && v.taglineLines === 1)),
    '本地图片和书封比例': v => !v.broken && v.coverFit && v.frameFit,
    '无脚本异常和静音模式音频请求': v => !v.errors.length && v.audioRequests === 0,
    '本机 LCP 不超过 500ms': v => v.lcp > 0 && v.lcp <= 500,
    '首屏布局偏移不超过 0.01': v => v.cls <= .01
  };
  const failed = Object.keys(checks).filter(key => !views.every(checks[key]));
  return { count: Object.keys(checks).length, failed };
}

function score(row, older = false) {
  const mobile = row[390], desktop = row[1440], both = [mobile, desktop];
  const reviewed = review.version === release.version &&
    (older || both.every(v => v.version === release.version || v.type === '离线'));
  const notes = reviewed && review.pages[row.page]?.[older ? 'before' : 'after'];
  const [visual, note] = notes || [null, '新版本待人工复核'];
  const fit = both.map(v => Math.max(0, 20 - 7 * Number(v.horizontal) - 4 * Number(!v.titleVisible) -
    3 * Number(!v.reading) - 2 * Number(!v.metadata) - 2 * Number(v.small > 0) - 4 * Number(v.broken > 0)));
  const usability = Math.max(0, 20 - 6 * Number(both.some(v => !v.nav)) - 4 * Number(!mobile.focus) -
    4 * Number(both.some(v => !v.contents || v.errors.length)) - 3 * Number(mobile.chapters > 1 && !mobile.toc) -
    2 * Number(mobile.pagination === false) - 2 * Number(mobile.type === '资源' && !mobile.resourceLinks) -
    2 * Number(mobile.remote > 0 || !!mobile.hasRemoteCover));
  const size = Math.max(...both.map(v => v.bytes)) / 1024;
  const cls = Math.max(...both.map(v => v.cls));
  const load = Math.max(0, 30 - Math.min(15, Math.ceil(size / 100)) - (cls > .1 ? 6 : cls > .01 ? 2 : cls ? 1 : 0)
    - 3 * Number(both.some(v => !v.lcp || v.lcp > 500)) - 2 * Number(mobile.remote > 0 || !!mobile.hasRemoteCover));
  const total = visual === null ? null : visual + (fit[0]+fit[1])/2 + usability + load;
  return { total, visual, fit, usability, load, note, size: Math.ceil(size) };
}
const data = rows.map(row => {
  const prev = shots.get(row.page);
  return {...row, acceptance: acceptance(row), score:score(row), first:prev ? score(prev, true) : null};
});
const average = items => {
  const rated = items.filter(n => n != null);
  return rated.length ? (rated.reduce((a,b) => a+b,0)/rated.length).toFixed(1) : '待复核';
};
const passed = data.filter(row => !row.acceptance.failed.length).length;
const overall = average(data.map(row => row.score.total));
const baseline = average(data.map(row => row.first?.total));
const comparable = data.filter(row => row.score.total !== null && previous.get(row.page)?.score?.total != null);
const change = comparable.length ? '<p>与 ' + archive.slice(8) + ' 同一批 ' + comparable.length +
  ' 页均分对比　' + average(comparable.map(row => previous.get(row.page).score.total)) + ' → ' +
  average(comparable.map(row => row.score.total)) + '</p>' : '';
const html = s => escapeHTML(String(s ?? '—'));
const summary = perf?.build?.version === release.version ? perf.pages.map(page =>
  (page.name === 'home' ? '首页' : '长文') + ' LCP ' + (page.median.lcpMs / 1000).toFixed(2) + ' 秒' +
    (page.median.revealMs ? '，开场完全淡出 ' + (page.median.revealMs / 1000).toFixed(2) + ' 秒' : '')).join('　') : '';
const cells = data.map(row => {
  const m = row[390], d = row[1440], s = row.score;
  const title = row.page === 'index.html' ? '首页 · ' + m.h1 : m.title.replace(/ \| Aike · Echo$/, '');
  const url = 'http://localhost:4002/' + encodeURI(row.page.replace(/index\.html$/, ''));
  const metric = v => Math.ceil(v.bytes/1024) + ' KiB · ' + (v.lcp || '—') + ' ms · ' + v.cls;
  const scores = [s.visual, s.fit[0], s.fit[1], s.usability, s.load];
  const labels = ['视觉','手机','电脑','操作','性能'];
  const reasons = [];
  if (m.small || d.small) reasons.push('有主要操作区低于 40px');
  if (m.horizontal || d.horizontal) reasons.push('存在横向溢出');
  if (m.broken || d.broken) reasons.push('首屏有本地图片未加载');
  if (m.errors.length || d.errors.length) reasons.push('有脚本报错');
  if (m.remote || m.hasRemoteCover) reasons.push('外站受阻时验证了备用画面，原始外链未实测，操作和性能各扣 2 分');
  if (m.cls || d.cls) reasons.push('观察到首屏布局偏移');
  const { count, failed } = row.acceptance;
  const last = previous.get(row.page);
  const lastScore = last?.score?.total;
  const comparison = lastScore == null || s.total === null ? '' :
    '<p>上版 ' + lastScore + ' → 本版 ' + s.total + ' 分　两端较大的首屏体积 ' +
    last.score.size + ' → ' + s.size + ' KiB</p>';
  return `<details data-type="${html(m.type)}" data-score="${s.total || 0}">
    <summary><b>${html(s.total)}</b><span class="name">${html(title)}<small>${html(m.type)}　${count - failed.length}/${count} 项通过　${html(row.page)}</small></span>
      <span class="nums">${scores.map((n,i) => '<span><i>'+labels[i]+'</i>'+html(n)+'</span>').join('')}</span></summary>
    <div class="detail">
      <p><strong>复核</strong>　${html(s.note)}</p>
      ${comparison}
      ${row.first ? '<p><strong>初查</strong>　'+html(row.first.note)+'</p>' : ''}
      <p>${failed.length ? '未通过　'+html(failed.join('、')) : '手机和桌面的十项检查均通过'}。首屏本地响应体积最多 ${s.size} KiB，按原公式扣 ${Math.min(15, Math.ceil(s.size/100))} 分。${html(reasons.join('，'))}</p>
      <p>手机　${metric(m)}<br>电脑　${metric(d)}<br><small>首屏本地响应体积 · 本机 LCP · 布局偏移累计值</small></p>
      <p><a href="${html(url)}" target="_blank" rel="noopener">打开本地页 ↗</a>
         ${row.first ? '　首轮 '+html(row.first.total)+' 分　<a href="first/'+m.file+'" target="_blank">首轮手机图</a>　<a href="first/'+d.file+'" target="_blank">首轮电脑图</a>' : ''}</p>
      <div class="pictures">${[m,d].map((v,i) => '<a href="final/'+v.file+'" target="_blank"><img loading="lazy" alt="'+(i?'电脑':'手机')+'首屏" src="final/'+v.file+'"></a>').join('')}</div>
    </div></details>`;
});
const report = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>逐页阅读体验评审 · Aike · Echo</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:52px 5vw 80px;max-width:1220px;background:#1a1c1d;color:#e2dfd6;font:16px/1.75 system-ui,sans-serif}
header{max-width:800px}h1{font:700 clamp(30px,5vw,50px) "PingFang SC","Microsoft YaHei",sans-serif;margin:18px 0}b,a,em{color:#e6c892}em{font:bold 36px "Courier New",sans-serif}p{margin:12px 0}
small{display:block;font:13px/1.6 system-ui;color:#b0b3af;overflow-wrap:anywhere}
a{text-underline-offset:4px}summary{cursor:pointer;display:flex;align-items:center;gap:20px;padding:18px 0;list-style:none}summary:hover,.guide>summary{color:#e6c892}
details{border-top:1px solid #ffffff25}b{min-width:48px;font:26px "Courier New",sans-serif}
nav{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}input,select,button{background:#262a2b;border:1px solid #555;color:inherit;font:inherit;padding:8px 14px;max-width:100%}
button{cursor:pointer}input{flex:1;min-width:180px}.name{flex:1;overflow-wrap:anywhere}.nums{display:flex;gap:24px;text-align:center}i{display:block;font:12px system-ui;color:#b0b3af}
.detail{margin:0 0 32px 68px}.pictures{display:grid;grid-template-columns:23% 1fr;gap:20px}.pictures img{width:100%}#count{padding:10px 0}
@media(max-width:760px){body{padding-top:28px}summary{flex-wrap:wrap;gap:12px}.nums{margin-left:60px;width:100%;gap:0;justify-content:space-between}.detail{margin-left:0}.pictures{grid-template-columns:1fr}.pictures img{max-width:100%}}
</style><header><small>Aike · Echo　／　${release.version}</small><h1>逐页阅读体验评审</h1>
<p><em>${overall}</em> 分　共 ${data.length} 页　${first.length?'首轮均分 '+baseline+' 分':''}</p>
${change}
<p>沿用原评分公式。只要有页面内容，首屏体积至少扣 1 分，因此综合分最高为 99。下方的检查通过率单独计算。</p>
<p><strong>${passed} / ${data.length} 页</strong> 通过全部十项双端检查。展开任意一页可看前后截图、实测数据和排版评语。${first.length ? '对照版为 '+review.baseline+'。' : ''}</p>
<p>${html(summary)}</p></header>
<details class="guide"><summary>评分标准与测试边界</summary>
<p>每个网址权重相同。视觉 30 分来自标题层级、图文构图和留白的逐页自评，属于主观判断。旧版沿用当时的版式评分。手机和电脑各 20 分，取平均值纳入总分。横向溢出扣 7，标题不可见、首屏本地图缺失各扣 4，正文字号、行高或行宽异常扣 3，元信息过高或主要操作区低于 40px 各扣 2。</p>
<p>操作 20 分，主要看导航和搜索入口、跳读链接、正文、脚本异常、章节和翻页标记。外部封面未验证扣 2。性能 30 分，两端首屏本地响应体取大值，每 100 KiB 扣 1（不足向上取整，最多 15），布局偏移按程度扣 1 至 6，本机 LCP 缺失或超过 500ms 扣 3，外部封面缺少实测扣 2。因此只要页面有内容就会扣分，综合分与检查通过率分开显示。</p>
<p>十项检查覆盖标题与主体、横向溢出、导航入口、主要控件高度、页脚可点击性、正文与目录、书封比例及首屏本地图、脚本异常和静音状态下的音频请求、本机 LCP ≤ 500ms、首屏布局偏移 ≤ 0.01。文章还检查了首段起点在首屏内、阅读统计排在一行。离线页无需页脚，只有文章页要求正文。</p>
<p>逐页数据来自 Chrome 本地无缓存单次采样，390×844 与 1440×960，屏蔽外部 HTTPS。静音并关闭动效，每页等首屏图片解码后再观察约 185ms，包括浏览器提早加载的部分懒图。表内 LCP 是本机未限速数据，布局偏移为短时累计。没有测试外站直播或不同手机的实际字体。慢网首次打开长文时，浏览器可能沿用无衬线后备字体，以保持段落位置。</p>
<p>页首限速样本仅含首页与最长的多章节文章，CPU 降速 4 倍，下行 10 Mbps，延迟 80 ms，未压缩静态响应，每页三次取中位数。所有评分均为本项目自评，未运行 Lighthouse。</p>
</details>
<nav><input id="q" aria-label="筛选页面" placeholder="查找标题或网址"><select id="type" aria-label="页面类型"><option value="">所有页面</option>${[...new Set(data.map(row=>row[390].type))].map(t=>'<option>'+html(t)+'</option>').join('')}</select><button id="sort">低分优先</button><span id="count"></span></nav>
<main>${cells.join('')}</main>
<script>
const q=document.querySelector('#q'),type=document.querySelector('#type'),list=document.querySelector('main'),items=[...list.children];
function filter(){for(const row of items)row.hidden=!!((type.value&&row.dataset.type!==type.value)||!row.querySelector('summary').textContent.toLowerCase().includes(q.value.toLowerCase()));document.getElementById('count').textContent=items.filter(row=>!row.hidden).length+' 页'}
q.oninput=type.onchange=filter;filter();
let sorted=false;document.getElementById('sort').onclick=function(){sorted=!sorted;list.replaceChildren(...(sorted?[...items].sort((a,b)=>a.dataset.score-b.dataset.score):items));this.textContent=sorted?'恢复顺序':'低分优先'};
</script></html>`;
fs.writeFileSync(path.join(out, 'index.html'), report);
fs.writeFileSync(path.join(out, 'scores.json'), JSON.stringify(data, null, 2));
console.log({pages: data.length, passed, overall, baseline, lowest: data.slice().sort((a,b)=>a.score.total-b.score.total).slice(0,3).map(r=>[r.page,r.score.total])});
