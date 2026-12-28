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
const portraitPages = new Set(rows.filter(row => row[390].portrait).map(row => row.index));
const shots = new Map(first.map(row => [row.page, row]));
const perf = fs.existsSync(path.join(out, 'performance.json')) ? read('performance.json') : null;

// Scores out of 30. The notes describe trade-offs visible in this edition.
function design(view, older) {
  if (view.section) return [19, '只有一条记录，桌面留白过多，手机年月标题容易折行。'];
  if (older && view.type === '资源') return [16, '只有占位文案，缺少可用入口。'];
  if (older && view.type === '文章' && portraitPages.has(view.id)) return [21, '竖版封面被横裁，原图构图不完整。'];
  if (view.type === '文章') {
    if (view.portrait) return [27, '保留整张竖版封面。手机首屏能看到的正文较少。'];
    if (view.h1.split('\n')[0].length > 18) return [26, '长标题已分行，中西文混排在窄屏仍较紧。'];
    if (!view.toc) return [26, '正文行宽稳定。原稿没有章节标题，长段落需要连续阅读。'];
    return [28, '主副标题与章节区分清楚，正文衬底让背景细节淡出。横图裁切会损失部分边缘。'];
  }
  switch (view.type) {
    case '首页': return older ? [28, '画面和站名有辨识度。小屏首篇标题仍需向下滚动。'] :
      [28, '站名字标、调谐刻度和远景形成清楚的阅读顺序。手机上仍需下滑查看首篇标题。'];
    case '文章列表': return [26, '日期、题目与摘要层次清楚。长摘要只展示前三行。'];
    case '单篇索引': return view.portrait
      ? [25, '竖图内容完整，两侧留白比横图多。']
      : [26, '封面和摘要帮助判断是否阅读。单篇结果在大屏下方仍留白。'];
    case '目录列表': return older ? [22, '长题目和副题挤在一起。'] :
      [25, '主副题分行方便扫读。条目少的月份，下方留白较多。'];
    case '分类与标签': return [25, '按篇数查找方便。长词条与短词条的视觉重量不一。'];
    case '声像': return older ? [20, '外链受阻时封面空白。'] :
      [24, '外链封面不可用时会显示电视测试图、期数与时长。多张测试图同时出现时，需依赖标题区分节目。'];
    case '关于': return [27, '行长与正文一致，连续的长段落在手机上略密。'];
    case '资源': return [24, '已有可用的站内索引和订阅入口，尚无作者整理的站外书单。'];
    case '离线': return [24, '无网络也能使用。无缓存时内容较少。'];
    default: return [null, '待审阅'];
  }
}

function score(row, older = false) {
  const mobile = row[390], desktop = row[1440], both = [mobile, desktop];
  const reviewed = release.version === '2026.12.28-02';
  const [visual, note] = reviewed ? design({...mobile, id: row.index}, older) : [null, '新版本待人工复核'];
  const fit = both.map(v => Math.max(0, 20 - 7 * Number(v.horizontal) - 4 * Number(!v.titleVisible) -
    3 * Number(!v.reading) - 2 * Number(!v.metadata) - 2 * Number(v.small > 0) - 4 * Number(v.broken > 0)));
  const usability = Math.max(0, 20 - 6 * Number(both.some(v => !v.nav)) - 4 * Number(!mobile.focus) -
    4 * Number(both.some(v => !v.contents || v.errors.length)) - 3 * Number(mobile.chapters > 1 && !mobile.toc) -
    2 * Number(mobile.pagination === false) - 2 * Number(mobile.type === '资源' && !mobile.resourceLinks) -
    2 * Number(mobile.remote > 0));
  const size = Math.max(...both.map(v => v.bytes)) / 1024;
  const cls = Math.max(...both.map(v => v.cls));
  const load = Math.max(0, 30 - Math.min(15, Math.ceil(size / 100)) - (cls > .1 ? 6 : cls > .01 ? 2 : cls ? 1 : 0)
    - 3 * Number(both.some(v => !v.lcp || v.lcp > 500)) - 2 * Number(mobile.remote > 0));
  const total = visual === null ? null : visual + (fit[0]+fit[1])/2 + usability + load;
  return { total, visual, fit, usability, load, note };
}
const data = rows.map(row => {
  const prev = shots.get(row.page);
  return {...row, score:score(row), first:prev ? score(prev, true) : null};
});
const average = items => {
  const rated = items.filter(n => n != null);
  return rated.length ? (rated.reduce((a,b) => a+b,0)/rated.length).toFixed(1) : '待复核';
};
const overall = average(data.map(row => row.score.total));
const baseline = average(data.map(row => row.first?.total));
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
  if (m.remote) reasons.push('外部图片未纳入传输量');
  if (m.cls || d.cls) reasons.push('观察到首屏布局偏移');
  return `<details data-type="${html(m.type)}" data-score="${s.total || 0}">
    <summary><b>${html(s.total)}</b><span class="name">${html(title)}<small>${html(m.type)}　${html(row.page)}</small></span>
      <span class="nums">${scores.map((n,i) => '<span><i>'+labels[i]+'</i>'+html(n)+'</span>').join('')}</span></summary>
    <div class="detail">
      <p>${html(s.note)} ${html(reasons.join('，'))}</p>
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
<p><em>${overall}</em> 分　共 ${data.length} 页　${first.length?'本轮初稿均分 '+baseline+' 分':''}</p>
<p>点击页面查看双端截图、实测数据和设计判断。初稿指同一次重构中目录页改版前的本地样稿。</p>
<p>${html(summary)}</p></header>
<details class="guide"><summary>评分标准与测试边界</summary>
<p>每个网址权重相同。视觉 30 分来自本次对标题层级、图文构图和留白的分版式评审，属于主观判断。同一版式复用基准分。手机和电脑各 20 分，取平均值纳入总分。横向溢出扣 7，标题不可见、首屏本地图缺失各扣 4，正文字号、行高或行宽异常扣 3，元信息过高或主要操作区低于 40px 各扣 2。</p>
<p>操作 20 分，主要看导航和搜索入口、跳读链接、正文、脚本异常、章节和翻页标记。外部封面未验证扣 2。性能 30 分，两端首屏本地响应体取大值，每 100 KiB 扣 1（不足向上取整，最多 15），布局偏移按程度扣 1 至 6，本机 LCP 缺失或超过 500ms 扣 3，外部封面缺少实测扣 2。仅供同项目回归比较。</p>
<p>逐页数据来自 Chrome 本地无缓存单次采样，390×844 与 1440×960，屏蔽外部 HTTPS。每页等首屏图片解码后再观察约 185ms，包括浏览器提早加载的部分懒图。表内 LCP 是本机未限速数据，布局偏移为短时累计。没有测试外站直播或不同手机的实际字体。慢网首次打开长文时，浏览器可能沿用无衬线后备字体，以保持段落位置。</p>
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
console.log({pages: data.length, overall, baseline, lowest: data.slice().sort((a,b)=>a.score.total-b.score.total).slice(0,3).map(r=>[r.page,r.score.total])});
