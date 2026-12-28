'use strict';
const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const clone = value => JSON.parse(JSON.stringify(value));
const state = { data:null, mode:'articles', key:null, dirty:false, changed:new Set(), busy:false, view:'edit' };
const legacyDraftKey = 'aike-echo-editor-draft-v1';
const draftPrefix = 'aike-echo-editor-draft-v2/';
const draftKey = draftPrefix + crypto.randomUUID();
let restoredDraft;
let draftTimer, previewTimer, previewSequence = 0, imageTarget = 'body';
const bindings = new Map();
const names = { articles:'文章', pages:'独立页面', media:'声像档案', settings:'站点与首页' };
function status(message, kind = '') { $('#status').textContent = message; $('#status').className = kind; }
async function api(route, data) {
  const response = await fetch(route, data === undefined ? {} : { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `请求失败 (${response.status})`);
  return result;
}
let disabled = [];
function busy(value) {
  state.busy = value;
  if (value) { disabled = [...document.querySelectorAll('button,input,textarea,select')].map(element => [element, element.disabled]); disabled.forEach(([element]) => { element.disabled = true; }); }
  else { disabled.forEach(([element, previous]) => { element.disabled = previous; }); disabled = []; $('#save').disabled = !state.dirty; }
}
function forgetRestoredDraft() {
  // A restored draft can also belong to another tab. Never remove its newer edits.
  if (restoredDraft && localStorage.getItem(restoredDraft.key) === restoredDraft.raw) {
    localStorage.removeItem(restoredDraft.key);
  }
  restoredDraft = null;
}
function listDrafts() {
  const list = $('#draft-list');
  const selected = list.value;
  const options = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === draftKey || (key !== legacyDraftKey && !key.startsWith(draftPrefix))) continue;
      try {
        const draft = JSON.parse(localStorage.getItem(key));
        if (draft.data?.format !== state.data.format) continue;
        const date = new Date(draft.savedAt);
        const title = draft.data.registry.articles[draft.key]?.title || names[draft.mode] || '工作台';
        const version = draft.data.revision === state.data.revision ? '' : '（项目已更新）';
        options.push({ time: date.getTime(), item: new Option(`${date.toLocaleString()} · ${title}${version}`, key) });
      } catch { /* An unreadable entry should not hide other drafts. */ }
    }
  } catch { /* Storage may be disabled. Saving to the project remains available. */ }
  list.replaceChildren(...options.sort((a,b) => b.time - a.time).map(option => option.item));
  if (options.some(option => option.item.value === selected)) list.value = selected;
  $('#draft-notice').hidden = !options.length;
}
function persistDraft() {
  clearTimeout(draftTimer);
  if (!state.dirty) return true;
  try {
    localStorage.setItem(draftKey, JSON.stringify({ data:state.data, mode:state.mode, key:state.key, savedAt:new Date().toISOString() }));
    forgetRestoredDraft();
    return true;
  } catch {
    status('无法保存浏览器草稿，请保存到项目或导出内容包。当前编辑仍在页面中。', 'error');
    return false;
  }
}
function clearCurrentDraft() {
  clearTimeout(draftTimer);
  try { localStorage.removeItem(draftKey); forgetRestoredDraft(); } catch { /* optional */ }
  listDrafts();
}
function dirty() {
  state.dirty = true; state.changed.add(`${state.mode}:${state.key}`); $('#save').disabled = state.busy;
  status('有未保存的修改 · 草稿暂存在此浏览器，点击“保存全部”写入项目。');
  clearTimeout(draftTimer); draftTimer = setTimeout(persistDraft, 700);
  renderList();
}
function records() {
  if (!state.data) return [];
  if (state.mode === 'articles') return state.data.articles.map(article => ({ key:article.key, ...state.data.registry.articles[article.key], body:article.body, date:article.date })).sort((a,b) => String(b.date).localeCompare(String(a.date)));
  if (state.mode === 'pages') return state.data.pages;
  if (state.mode === 'media') return state.data.registry.media.items.map(item => ({ ...item, key:item.id }));
  return [];
}
function current() {
  if (state.mode === 'articles') return state.data.articles.find(item => item.key === state.key);
  if (state.mode === 'pages') return state.data.pages.find(item => item.key === state.key);
  return state.data.registry.media.items.find(item => item.id === state.key);
}
function renderList() {
  const query = $('#search').value.trim().toLowerCase();
  const items = query ? records().filter(item => JSON.stringify(item).toLowerCase().includes(query)) : records();
  $('#records').innerHTML = items.map(item => `<button type="button" class="record ${item.key === state.key ? 'active' : ''}" data-key="${escapeHtml(item.key)}" aria-pressed="${item.key === state.key}"><strong>${state.changed.has(`${state.mode}:${item.key}`) ? '<span class="dot">● </span>' : ''}${escapeHtml(item.title || '未命名')}</strong><small>${escapeHtml(state.mode === 'pages' ? `/${item.key}/` : `${String(item.date || '').slice(0,10)} · ${(item.categories || item.tags || []).slice(0,2).join(' / ') || item.platform || '待分类'}`)}</small></button>`).join('');
  if (!items.length) $('#records').innerHTML = '<p class="hint">没有匹配的内容。</p>';
  $('#list-count').textContent = `${items.length} / ${records().length} 项`;
  $('#article-count').textContent = state.data?.articles.length ?? '—';
  $('#page-count').textContent = state.data?.pages.length ?? '—';
  $('#media-count').textContent = state.data?.registry.media.items.length ?? '—';
}
function field(object, key, label, options = {}) {
  const id = `field-${bindings.size}`;
  bindings.set(id, { object, key, ...options });
  const value = options.list ? (object[key] || []).join('，') : object[key] ?? '';
  if (options.check) return `<label class="check ${options.full ? 'full' : ''}"><input id="${id}" data-bind="${id}" type="checkbox" ${value ? 'checked' : ''}>${escapeHtml(label)}</label>`;
  const attrs = `id="${id}" data-bind="${id}" ${options.readonly ? 'readonly' : ''}`;
  const input = options.area ? `<textarea ${attrs} rows="${options.rows || 3}">${escapeHtml(value)}</textarea>`
    : options.select ? `<select ${attrs}>${options.select.map(([val,title]) => `<option value="${escapeHtml(val)}" ${val === value ? 'selected' : ''}>${escapeHtml(title)}</option>`).join('')}</select>`
      : `<input ${attrs} type="${options.type || 'text'}" value="${escapeHtml(value)}" ${options.title ? 'class="title-input"' : ''}>`;
  return `<label class="${options.full ? 'full' : ''}">${escapeHtml(label)}${input}</label>`;
}
function writing(item) {
  return `<div class="writing-tools"><button type="button" data-insert="heading">H2 章节</button><button type="button" data-insert="bold">B 加粗</button><button type="button" data-insert="quote">引用</button><button type="button" data-insert="link">链接</button><button type="button" data-image="body">图片 ↑</button><button type="button" id="download-md">导出 Markdown</button><span class="spacer"></span>${[['edit','编辑'],['split','对照'],['preview','预览']].map(([key,label]) => `<button type="button" data-view="${key}" class="${state.view === key ? 'selected' : ''}">${label}</button>`).join('')}</div><div class="writing ${state.view}"><textarea id="body" aria-label="Markdown 正文" spellcheck="false">${escapeHtml(item.body)}</textarea><iframe id="preview" title="正文阅读预览" sandbox="" referrerpolicy="no-referrer"></iframe></div><div class="body-footer"><span id="word-count"></span><span>支持 Markdown 与 HTML 表格 · Ctrl / ⌘ + S 保存</span></div><details class="help"><summary>写作提示与预览说明</summary><p>章节：## 章节标题；加粗：**文字**；图片：![说明](图片网址)；链接：[文字](网址)。长文建议使用二级、三级章节标题。</p><p>这里预览正文排版，Hexo 特殊标签、目录和播放器请在“网站预览”中检查。已有文章的地址和发布日期保持固定；网页编辑过的内容以管理台正文为准。</p></details>`;
}
function renderEditor() {
  clearTimeout(previewTimer); previewSequence++;
  bindings.clear();
  const form = $('#form');
  const item = state.mode === 'settings' ? null : current();
  $('#empty').hidden = !!item || state.mode === 'settings'; form.hidden = !$('#empty').hidden;
  if (form.hidden) return;
  if (state.mode === 'articles') {
    const entry = state.data.registry.articles[item.key];
    form.innerHTML = field(entry,'title','文章标题',{title:true}) + `<p class="file-info">${escapeHtml(item.file || `${item.key} · 新文章`)} · ${escapeHtml(item.date.slice(0,10))}</p><details class="meta"><summary>文章信息 · 作者、分类、摘要与封面</summary><div class="fields">` +
      field(entry,'author','作者') + field(item,'date','发布日期（已有文章保持不变）',{readonly:!!item.file}) + field(entry,'categories','分类（逗号分隔）',{list:true}) + field(entry,'tags','标签（逗号分隔）',{list:true}) + field(entry,'description','首页摘要（留空时自动提取正文）',{area:true,full:true}) + field(item,'header_image','封面图片网址',{full:true}) + `<div class="full"><button type="button" data-image="header_image">上传封面到 R2</button></div>` + field(item,'comments','允许这篇文章显示评论',{check:true}) + '</div></details>' + writing(item);
  } else if (state.mode === 'pages') {
    form.innerHTML = field(item,'title','页面标题',{title:true}) + `<p class="file-info">source/${escapeHtml(item.key)}/index.md</p>` + (['tags','categories','media'].includes(item.type) ? '<p class="section-note">正文显示在自动生成的索引之前。声像标题与简介在“站点与首页”中设置。</p>' : '') + '<details class="meta"><summary>页面信息 · 展示标题、简介与评论</summary><div class="fields">' + field(item,'hero_title','页面展示标题（留空使用现有默认）') + field(item,'description','页面简介（留空使用现有默认）',{area:true}) + field(item,'comments','允许此页面显示评论',{check:true}) + '</div></details>' + writing(item);
  } else if (state.mode === 'media') {
    form.innerHTML = field(item,'title','节目标题',{title:true}) + `<p class="file-info">固定 ID · ${escapeHtml(item.id)}</p><div class="fields">` + [['episode','期数'],['platform','平台'],['date','日期'],['duration','时长'],['url','原页面网址'],['embed','嵌入播放器网址'],['cover','封面网址']].map(([key,label]) => field(item,key,label)).join('') + field(item,'tags','标签（逗号分隔）',{list:true}) + field(item,'description','节目简介',{area:true,full:true,rows:5}) + `</div><div class="actions"><button type="button" data-image="cover">上传封面到 R2</button><button type="button" id="remove-media" class="danger">删除这条声像</button></div><p class="hint">播放器填写嵌入地址；完整播放效果请保存后查看网站预览。</p>`;
  } else {
    const data = state.data;
    const home = data.registry.homepage;
    const media = data.registry.media;
    form.innerHTML = '<section class="settings-block"><h2>站点身份</h2><div class="fields">' + [['title','站点名称'],['subtitle','副标题'],['author','默认作者'],['keywords','搜索关键词'],['description','站点简介']].map(([key,label]) => field(data.site,key,label,{full:key==='description',area:key==='description'})).join('') + '</div><p class="hint">站点名称等配置保存后，正在运行的 Hexo 预览需要重新启动才能更新。</p></section>' +
      '<section class="settings-block"><h2>首页与页脚</h2><div class="fields">' + field(home,'kicker','首页主标题（默认“艾声回响”）') + field(home,'footer_signoff','页脚落款（留空隐藏）') + field(home,'featured_article','首页精选文章',{full:true,select:[['','自动使用最新文章'],...data.articles.map(article => [article.key,data.registry.articles[article.key].title])]}) + '</div></section>' +
      '<section class="settings-block"><h2>声像页面</h2><div class="fields">' + field(media.page,'title','展示标题') + field(media.page,'kicker','英文引题') + field(media.page,'description','页面简介',{area:true,full:true}) + field(media,'featured','精选声像',{full:true,select:[['','自动使用第一条'],...media.items.map(item => [item.id,item.title])]}) + '</div></section>' +
      '<section class="settings-block"><h2>评论显示</h2>' + field(data.comments,'enabled','启用 Giscus 评论',{check:true}) + '<div class="fields">' + [['posts','文章页'],['home','首页'],['about','关于页'],['media','声像页']].map(([key,label]) => field(data.comments.surfaces,key,label,{check:true})).join('') + '</div><p class="hint">评论内容由 GitHub Discussions 管理。' + (/^[\w.-]+\/[\w.-]+$/.test(data.comments.repo) ? `<a href="https://github.com/${escapeHtml(data.comments.repo)}/discussions" target="_blank" rel="noopener">打开评论讨论区 ↗</a>` : '') + '</p></section>';
  }
  // Parsing textarea HTML strips one leading newline. Restore exact input values.
  for (const [id, binding] of bindings) {
    if (binding.area) document.getElementById(id).value = binding.object[binding.key] ?? '';
  }
  if ($('#body')) { $('#body').value = item.body; wordCount(); schedulePreview(); }
}
function render() {
  document.body.classList.toggle('settings-mode',state.mode === 'settings');
  $('#section-title').textContent = names[state.mode];
  document.querySelectorAll('[data-mode]').forEach(button => { button.classList.toggle('active',button.dataset.mode === state.mode); });
  $('#new').hidden = !['articles','media'].includes(state.mode);
  $('#version').textContent = `LOCAL / ${state.data.version || 'CONTENT STUDIO'}`;
  renderList(); renderEditor();
}
function wordCount() { if ($('#word-count')) $('#word-count').textContent = `${current().body.replace(/\s/g,'').length.toLocaleString()} 字符 · ${(current().body.match(/^#{1,6}\s+.+/gm) || []).length} 个章节`; }
function schedulePreview() {
  clearTimeout(previewTimer);
  if (state.view === 'edit' || !$('#body')) return;
  const sequence = ++previewSequence;
  const body = current().body;
  previewTimer = setTimeout(async () => {
    try { const result = await api('/api/preview',{body}); if (sequence === previewSequence && $('#preview')) $('#preview').srcdoc = result.html; }
    catch(error) { if (sequence === previewSequence) status(`预览失败：${error.message}`,'error'); }
  }, 450);
}
function insert(before, after = '', placeholder = '文字') {
  const input = $('#body'); if (!input) return;
  const start = input.selectionStart, end = input.selectionEnd;
  const selected = input.value.slice(start,end) || placeholder;
  input.setRangeText(before + selected + after,start,end,'select');
  input.dispatchEvent(new Event('input',{bubbles:true})); input.focus();
}
function download(name, content, type='application/json') {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const anchor = document.createElement('a'); anchor.href=url; anchor.download=name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
}
function exportContent() { if (state.data) download(`aike-echo-content-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(state.data,null,2)); }
function newArticle() {
  const key = `${new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'}).replace(/-/g,'')}_entry-${crypto.randomUUID().slice(0,8)}`;
  state.data.registry.articles[key] = { title:'未命名文章',author:state.data.site.author || state.data.registry.defaults.author,description:'',categories:[],tags:[] };
  state.data.articles.unshift({key,body:'',date:new Date().toISOString(),header_image:'',comments:true});
  state.key=key; dirty(); render();
}
async function load(initial = false) {
  if (state.busy) return;
  if (state.dirty && !confirm('重新载入会丢弃当前草稿。建议先导出内容包。继续载入？')) return;
  busy(true);
  try {
    state.data = await api('/api/workspace'); state.dirty=false; state.changed.clear();
    if (!records().some(item => item.key === state.key)) state.key=records()[0]?.key || null;
    render(); status(`已载入 ${state.data.articles.length} 篇文章、${state.data.pages.length} 个页面、${state.data.registry.media.items.length} 条声像。`,'success');
    if (initial) listDrafts(); else clearCurrentDraft();
  } catch(error) { status(`载入失败：${error.message}`,'error'); }
  finally { busy(false); }
}
async function save() {
  if (!state.data || state.busy || !state.dirty) return;
  persistDraft();
  busy(true); status('正在保存文章、页面与配置，并创建备份…');
  try {
    state.data = await api('/api/workspace/save',state.data); state.dirty=false; state.changed.clear();
    clearCurrentDraft(); render();
    status(`已保存到项目${state.data.backup ? ` · 备份：${state.data.backup}` : ''}。本地预览会更新；站点配置修改需重启预览。`,'success');
  } catch(error) { status(error.message + (persistDraft() ? '' : ' 浏览器草稿保存失败，请立即导出内容包。'),'error'); }
  finally { busy(false); }
}
function mergeBundle(bundle) {
  if (bundle?.format !== 'aike-echo-content/v1' || !Array.isArray(bundle.articles) || !Array.isArray(bundle.pages) || !bundle.registry?.articles || !Array.isArray(bundle.registry?.media?.items) || !bundle.site || !bundle.comments?.surfaces) throw new Error('不是有效的 Aike Echo 内容包');
  const next = clone(state.data);
  const keys = new Set(), pageKeys = new Set();
  const strings = (object, fields) => { for (const key of fields) if (object[key] !== undefined && typeof object[key] !== 'string') throw new Error(`内容包字段 ${key} 应为文本`); };
  const tags = object => { for (const key of ['categories','tags']) if (object[key] !== undefined && (!Array.isArray(object[key]) || object[key].some(item => typeof item !== 'string'))) throw new Error('分类和标签应为文本列表'); };
  for (const article of bundle.articles) {
    if (!/^\d{8}_[^\\/:*?"<>|]+$/.test(article.key) || keys.has(article.key) || typeof article.body !== 'string' || typeof article.date !== 'string') throw new Error('内容包文章标识或正文不正确');
    keys.add(article.key);
    const entry = bundle.registry.articles[article.key];
    if (!entry || typeof entry.title !== 'string') throw new Error('内容包缺少文章标题');
    strings(entry,['title','author','description']); tags(entry); strings(article,['header_image']);
    const existing = next.articles.find(item => item.key === article.key);
    if (existing) {
      existing.body = article.body;
      if (article.header_image !== undefined) existing.header_image = article.header_image;
      if (typeof article.comments === 'boolean') existing.comments = article.comments;
    }
    else next.articles.push({...article,file:undefined});
    const target = next.registry.articles[article.key] ||= {};
    for (const field of ['title','author','description','categories','tags']) if (entry[field] !== undefined) target[field] = entry[field];
  }
  for (const page of bundle.pages) {
    if (pageKeys.has(page.key)) throw new Error('内容包包含重复的页面');
    pageKeys.add(page.key);
    strings(page,['title','hero_title','description','body']);
    const existing = next.pages.find(item => item.key === page.key);
    if (!existing || typeof page.body !== 'string' || typeof page.title !== 'string') throw new Error(`内容包包含未知或无效页面：${page.key}`);
    for (const field of ['title','hero_title','description','body']) if (page[field] !== undefined) existing[field] = page[field];
    if (typeof page.comments === 'boolean') existing.comments = page.comments;
  }
  const ids = new Set();
  for (const item of bundle.registry.media.items) {
    if (!item || typeof item.id !== 'string' || typeof item.title !== 'string' || ids.has(item.id)) throw new Error('声像 ID 或标题无效');
    ids.add(item.id); strings(item,['description','date','episode','platform','duration','url','embed','cover']); tags(item);
    const index = next.registry.media.items.findIndex(existing => existing.id === item.id);
    if (index < 0) next.registry.media.items.push(item); else next.registry.media.items[index]={...next.registry.media.items[index],...item};
  }
  strings(bundle.registry.media.page || {},['title','kicker','description']);
  strings(bundle.registry.homepage || {},['kicker','footer_signoff','featured_article']);
  strings(bundle.site,['title','subtitle','author','description','keywords']);
  next.registry.media.page = {...next.registry.media.page,...bundle.registry.media.page};
  if (bundle.registry.media.featured !== undefined) next.registry.media.featured = bundle.registry.media.featured;
  next.registry.homepage = {...next.registry.homepage,...bundle.registry.homepage};
  for (const key of ['title','subtitle','author','description','keywords']) if (bundle.site[key] !== undefined) next.site[key]=bundle.site[key];
  if (typeof bundle.registry.defaults?.author === 'string') next.registry.defaults.author = bundle.registry.defaults.author;
  if (typeof bundle.comments.enabled === 'boolean') next.comments.enabled=bundle.comments.enabled;
  for (const key of ['posts','home','about','media']) if (typeof bundle.comments.surfaces[key] === 'boolean') next.comments.surfaces[key]=bundle.comments.surfaces[key];
  return next;
}
async function filePayload(file) {
  if (file.size > 20*1024*1024) throw new Error('单个文件最多 20 MB');
  return new Promise((resolve,reject) => { const reader=new FileReader(); reader.onload=() => resolve({name:file.name,data:reader.result.split(',')[1]}); reader.onerror=() => reject(new Error('读取文件失败')); reader.readAsDataURL(file); });
}
async function importFiles(files) {
  if (state.busy || !state.data || !files.length) return;
  const target=$('#import-target').value;
  if (target==='replace' && (files.length!==1 || !['articles','pages'].includes(state.mode) || !current() || /\.json$/i.test(files[0].name))) { $('#import-results').textContent='替换正文时，请先选择文章或页面，再导入单个 Word、Markdown 或文本文件。'; return; }
  if (target==='replace' && !confirm('导入内容将替换当前草稿正文，保存前请检查预览。继续？')) return;
  busy(true); $('#import-results').replaceChildren();
  let success=0;
  for (const file of files) {
    const row=document.createElement('div'); row.className='import-result'; row.textContent=`正在处理 ${file.name}…`; $('#import-results').append(row);
    try {
      if (/\.json$/i.test(file.name)) {
        if (file.size > 20*1024*1024) throw new Error('内容包超过 20 MB');
        const next=mergeBundle(JSON.parse(await file.text()));
        if (!confirm(`内容包包含 ${next.articles.length} 篇文章的合并结果。同标识内容会替换当前草稿，并导入页面、声像和站点设置；不会删除未包含的记录。继续？`)) { row.textContent=`${file.name} · 已取消`; continue; }
        state.data=next;
      } else {
        const result=await api('/api/import',await filePayload(file));
        if (target==='replace') { current().body=result.article.body; if (state.mode==='articles' && result.article.header_image) current().header_image=result.article.header_image; }
        else { state.data.registry.articles[result.article.key]=result.entry; state.data.articles.unshift(result.article); state.mode='articles'; state.key=result.article.key; }
      }
      success++; dirty(); row.className='import-result ok'; row.textContent=`✓ ${file.name} · 已导入草稿，等待保存`;
    } catch(error) { row.className='import-result error'; row.textContent=`${file.name} · ${error.message}`; }
  }
  render(); busy(false); $('#import-files').value='';
  if (persistDraft()) status(`导入完成，${success}/${files.length} 份成功。请检查内容后保存。失败原因见导入窗口。`,success===files.length ? 'success':'error');
}
$('#form').addEventListener('submit',event => event.preventDefault());
$('#form').addEventListener('input',event => {
  const input=event.target;
  if (input.id==='body') { current().body=input.value; wordCount(); schedulePreview(); dirty(); return; }
  const binding=bindings.get(input.dataset.bind); if (!binding) return;
  binding.object[binding.key]=binding.check ? input.checked : binding.list ? [...new Set(input.value.split(/[,，;；\n]/).map(value => value.trim()).filter(Boolean))] : input.value;
  if (state.mode==='settings' && binding.object===state.data.site && binding.key==='author') state.data.registry.defaults.author=input.value;
  dirty();
});
$('#form').addEventListener('click',event => {
  const button=event.target.closest('button'); if (!button || state.busy) return;
  if (button.dataset.view) { state.view=button.dataset.view; $('.writing').className=`writing ${state.view}`; document.querySelectorAll('[data-view]').forEach(item => item.classList.toggle('selected',item.dataset.view===state.view)); schedulePreview(); }
  if (button.dataset.insert) { const syntax={heading:['\n## ','','章节标题'],bold:['**','**'],quote:['\n> ',''],link:['[','](https://example.com)','链接文字']}; insert(...syntax[button.dataset.insert]); }
  if (button.dataset.image) { imageTarget=button.dataset.image; $('#image-files').click(); }
  if (button.id==='remove-media' && confirm('删除这条声像记录？保存后生效，原内容会保留在本地备份。')) {
    (state.data.deletedMedia ||= []).push(state.key);
    state.data.registry.media.items=state.data.registry.media.items.filter(item => item.id!==state.key);
    if(state.data.registry.media.featured===state.key)state.data.registry.media.featured='';
    state.key=records()[0]?.key; dirty(); render();
  }
  if (button.id==='download-md') {
    const item=current(), entry=state.mode==='articles' ? {...state.data.registry.articles[item.key],date:item.date,header_image:item.header_image,comments:item.comments} : {title:item.title,hero_title:item.hero_title,description:item.description,comments:item.comments};
    const front=Object.entries(entry).filter(([key])=>!['id','post_file','body_source','frontmatter'].includes(key)).map(([key,value])=>`${key}: ${JSON.stringify(value)}`).join('\n');
    download(`${entry.title.replace(/[\\/:*?"<>|]/g,'-')}.md`,`---\n${front}\n---\n${item.body}`,'text/markdown');
  }
});
$('#image-files').addEventListener('change',async event => {
  const file=event.target.files[0]; if(!file || state.busy)return;
  busy(true); status('正在上传图片到 R2…');
  try { const result=await api('/api/images',{files:[await filePayload(file)]}); const url=result.images[0].url;
    if(imageTarget==='body')insert('![',`](${url})`,'图片说明'); else { current()[imageTarget]=url; dirty(); renderEditor(); }
    status('图片已上传并插入草稿，保存后生效。','success');
  } catch(error){status(error.message,'error');} finally {busy(false);event.target.value='';}
});
$('#records').addEventListener('click',event => { const button=event.target.closest('[data-key]'); if(button && !state.busy){state.key=button.dataset.key;render();} });
document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click',()=>{ if(!state.data || state.busy)return;state.mode=button.dataset.mode;state.key=records()[0]?.key || null;$('#search').value='';render(); }));
$('#search').addEventListener('input',renderList);
$('#new').addEventListener('click',()=>{if(!state.data || state.busy)return;if(state.mode==='articles')newArticle();else{const item={id:`media-${crypto.randomUUID().slice(0,8)}`,title:'未命名声像',date:new Date().toISOString().slice(0,10),tags:[],platform:'Bilibili',type:'video'};state.data.registry.media.items.unshift(item);state.key=item.id;dirty();render();}});
$('#save').addEventListener('click',save);$('#reload').addEventListener('click',()=>load());$('#export').addEventListener('click',exportContent);
$('#import-open').addEventListener('click',()=>{if(state.data)$('#import-dialog').showModal();});$('#import-close').addEventListener('click',()=>$('#import-dialog').close());
$('#import-dialog').addEventListener('cancel',event=>{if(state.busy)event.preventDefault();});
$('#import-files').addEventListener('change',event=>importFiles([...event.target.files]));
$('#dropzone').addEventListener('dragover',event=>{event.preventDefault();$('#dropzone').classList.add('drag');});$('#dropzone').addEventListener('dragleave',()=>$('#dropzone').classList.remove('drag'));
$('#dropzone').addEventListener('drop',event=>{event.preventDefault();$('#dropzone').classList.remove('drag');importFiles([...event.dataTransfer.files]);});
$('#restore-draft').addEventListener('click',()=>{
  try {
    const key = $('#draft-list').value;
    const raw = localStorage.getItem(key);
    if (!raw) { listDrafts(); throw new Error('该草稿已在其他窗口处理'); }
    const draft = JSON.parse(raw);
    const stale = draft.data.revision !== state.data.revision;
    if (state.dirty && !confirm('恢复这份草稿将替换当前窗口中的修改。继续恢复？')) return;
    restoredDraft = { key, raw };
    state.data=draft.data;
    state.mode=Object.hasOwn(names,draft.mode) ? draft.mode : 'articles';
    state.key=draft.key || records()[0]?.key;
    dirty(); render();
    if (stale) status('已恢复旧版草稿，保存时会检查冲突。请先导出需要保留的文章，再重新载入最新项目。','error');
    $('#draft-notice').hidden=true;
  } catch(error) { status(`无法恢复草稿，${error.message}`,'error'); }
});
$('#discard-draft').addEventListener('click',()=>{
  const key = $('#draft-list').value;
  if (!confirm('删除选中的浏览器草稿？项目中的内容不受影响。')) return;
  localStorage.removeItem(key); listDrafts();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) persistDraft(); });
window.addEventListener('beforeunload',event=>{if(state.dirty || state.busy){persistDraft();event.preventDefault();event.returnValue='';}});
window.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();save();}});
load(true);
