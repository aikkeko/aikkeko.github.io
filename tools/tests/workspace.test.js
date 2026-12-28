'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const yaml = require('js-yaml');
const JSZip = require('jszip');
const vm = require('vm');
const { createWorkspace, updateScalars, preview } = require('../../content-manager/workspace');
const store = require('../lib/content-store');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aike-workspace-test-'));
  const postsRoot = path.join(root, 'source/_posts'), archivePath = path.join(root, 'source/_data/archive.yml');
  fs.mkdirSync(postsRoot, { recursive:true }); fs.mkdirSync(path.dirname(archivePath), { recursive:true });
  fs.mkdirSync(path.join(root, 'source/about'));
  fs.writeFileSync(path.join(root, 'source/about/index.md'), '---\ntitle: 关于\ntype: about\n---\n原关于页');
  const articles = {};
  for (const name of ['测试','保留']) {
    const key = `20260910_${name}`, file = `2026-09-10-${name}.md`;
    articles[key] = {title:name,author:'作者',description:'',categories:[],tags:[],id:store.stableId(key),post_file:file};
    fs.writeFileSync(path.join(postsRoot,file), `---\ntitle: ${name}\ndate: 2026-09-10\narticle_id: ${store.stableId(key)}\nsource_key: ${key}\npermalink: ${name}.html\ncustom: keep\n---\n${name}原正文`);
  }
  const untouched = path.join(postsRoot,articles['20260910_保留'].post_file);
  fs.writeFileSync(untouched,(fs.readFileSync(untouched,'utf8')+'\n\n第二段').replace(/\n/g,'\r\n'));
  articles['20260910_保留'].custom = { keep: 'value' };
  articles['20260910_保留'].tags = Array.from({length:25}, (_,i) => 'tag'+i);
  fs.writeFileSync(archivePath,yaml.dump({defaults:{author:'作者'},homepage:{featured_article:''},articles,media:{
    page:{title:'声像',kicker:'SIGNAL',description:''},featured:'',items:[{id:'legacy',type:'audio',title:'已有音频',custom:'keep'}]
  }}));
  fs.writeFileSync(path.join(root,'_config.yml'),'# keep config\ntitle: 原站点\nsubtitle: 副标题\ndescription: 简介\nauthor: 作者\nkeywords: [文学, 游戏] # preserve this list\npermalink: :title.html\ndeploy:\n  branch: main\n');
  fs.writeFileSync(path.join(root,'source/_data/comments.yml'),'enabled: true\nsurfaces:\n  posts: true\n  home: false\n  about: true\n  media: true\nrepo: test/discussions\nrepo_id: keep-id\n');
  t.after(() => { if (path.dirname(root)===os.tmpdir() && path.basename(root).startsWith('aike-workspace-test-')) fs.rmSync(root,{recursive:true,force:true}); });
  return {root,postsRoot,archivePath};
}

test('workspace API edits all content atomically, keeps stable URLs and rejects unsafe or stale writes', async t => {
  const f = fixture(t);
  const probe = http.createServer(); await new Promise(resolve => probe.listen(0,'127.0.0.1',resolve));
  const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath,[path.resolve(__dirname,'../../content-manager/server.js'),'--no-open'],{
    env:{...process.env,CONTENT_MANAGER_ROOT:f.root,CONTENT_MANAGER_PORT:String(port)},windowsHide:true,stdio:'pipe'
  });
  let output=''; child.stderr.on('data',data=>{output+=data;});
  t.after(async()=>{child.kill();if(child.exitCode===null)await new Promise(resolve=>child.once('exit',resolve));});
  const base=`http://127.0.0.1:${port}`;
  let data;
  for(let i=0;i<60;i++){try{data=await(await fetch(base+'/api/workspace')).json();break;}catch{await new Promise(resolve=>setTimeout(resolve,100));}}
  assert.ok(data?.revision,output);
  const post = (route,payload,headers={})=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',Origin:base,...headers},body:JSON.stringify(payload)});
  const untouched=fs.readFileSync(path.join(f.postsRoot,'2026-09-10-保留.md'),'utf8');
  const original=structuredClone(data);
  await t.test('no-op save leaves existing posts and pages byte-identical',async()=>{
    const response=await post('/api/workspace/save',data);assert.equal(response.status,200);data=await response.json();
    assert.equal(fs.readFileSync(path.join(f.postsRoot,'2026-09-10-保留.md'),'utf8'),untouched);
    assert.equal(data.backup,null);
  });
  await t.test('body, cover, page, media and site changes share a backup; URL fields survive',async()=>{
    const article=data.articles.find(item=>item.key==='20260910_测试');article.body='## 新章节\n\n新正文';article.header_image='https://example.com/cover.jpg';article.comments=false;
    data.registry.articles[article.key].title='修改后的标题';
    data.pages[0].body='## 关于我\n\n新的介绍';data.pages[0].hero_title='关于作者';data.site.title='新的站点';
    data.registry.media.items.push({id:'one',title:'一期节目',tags:[],url:'https://example.com/video'});
    const response=await post('/api/workspace/save',data);assert.equal(response.status,200,await response.clone().text());data=await response.json();
    assert.ok(fs.existsSync(path.join(f.root,data.backup,'manifest.json')));
    const result=store.parsePost(fs.readFileSync(path.join(f.postsRoot,'2026-09-10-测试.md'),'utf8'));
    assert.equal(result.body,article.body);assert.equal(result.front.permalink,'测试.html');assert.equal(result.front.custom,'keep');assert.equal(result.front.comments,false);
    assert.equal(result.front.article_id,store.stableId(article.key));assert.equal(result.front.header_image,article.header_image);
    assert.equal(data.registry.articles[article.key].body_source,'editor');
    assert.equal(fs.readFileSync(path.join(f.postsRoot,'2026-09-10-保留.md'),'utf8'),untouched);
    const config=fs.readFileSync(path.join(f.root,'_config.yml'),'utf8');
    assert.equal(yaml.load(config).deploy.branch,'main');
    assert.match(config,/keywords: \[文学, 游戏\] # preserve this list/);
    assert.deepEqual(data.registry.articles['20260910_保留'], original.registry.articles['20260910_保留']);
    assert.deepEqual(data.registry.media.items[0], original.registry.media.items[0]);
  });
  await t.test('rejects truncation, incomplete media and filename collisions without making any writes',async()=>{
    for (const mutate of [
      value => { value.registry.articles['20260910_测试'].description = '多'.repeat(4001); },
      value => { value.registry.articles['20260910_测试'].tags = Array.from({length:25}, (_,i) => 'tag'+i); },
      value => { value.registry.media.items[1].url = 'https://example.org/' + 'a'.repeat(1001); },
      value => { value.registry.media.items = []; },
      value => {
        for (const key of ['20260910_Case', '20260910_case']) {
          value.registry.articles[key] = { title: key };
          value.articles.push({ key, body:'新内容', date:'2026-09-10' });
        }
      }
    ]) {
      const invalid=structuredClone(data);
      invalid.pages[0].body = '不应写入';
      mutate(invalid);
      assert.equal((await post('/api/workspace/save', invalid)).status,400);
    }
    assert.equal((await(await fetch(base+'/api/workspace')).json()).revision, data.revision);
    data.deletedMedia=['one'];
    data.registry.media.items.pop();
    const saved=await post('/api/workspace/save',data);
    assert.equal(saved.status,200);
    data=await saved.json();
    assert.deepEqual(data.registry.media.items,original.registry.media.items);
  });
  await t.test('stale revisions, missing pages and path traversal never partially save',async()=>{
    assert.equal((await post('/api/workspace/save',original)).status,409);
    const before=fs.readFileSync(f.archivePath,'utf8');
    const invalid=structuredClone(data);invalid.site.title='不得保存';invalid.pages=[];
    assert.equal((await post('/api/workspace/save',invalid)).status,400);
    const invalidPath=structuredClone(data);invalidPath.registry.articles['20260910_../../escape']={title:'bad'};invalidPath.articles.push({key:'20260910_../../escape',body:'bad',date:'2026-09-10'});
    assert.equal((await post('/api/workspace/save',invalidPath)).status,400);
    assert.equal(fs.readFileSync(f.archivePath,'utf8'),before);
    assert.equal((await post('/api/workspace/save',data,{Origin:'https://untrusted.example'})).status,403);
    assert.equal((await post('/api/workspace/save',data,{'Content-Type':'text/plain'})).status,415);
  });
  await t.test('Markdown imports remain drafts until save and create unique stable identities',async()=>{
    const response=await post('/api/import',{name:'导入.md',data:Buffer.from('---\ntitle: 导入标题\ntags: [文学]\n---\n## 章节\n\n导入正文').toString('base64')});
    assert.equal(response.status,200);const imported=await response.json();
    assert.equal(fs.readdirSync(f.postsRoot).length,2);
    data.registry.articles[imported.article.key]=imported.entry;data.articles.push(imported.article);
    const saved=await post('/api/workspace/save',data);assert.equal(saved.status,200,await saved.clone().text());data=await saved.json();
    assert.equal(data.articles.length,3);assert.equal(fs.readdirSync(f.postsRoot).length,3);
    const bad=await post('/api/import',{name:'bad.md',data:Buffer.from('![](../../.env)').toString('base64')});assert.equal(bad.status,400);
    for(const content of [Buffer.from([0xff,0xfe,0x72]), Buffer.from('---\ntitle: 空文档\n---\n'), Buffer.from('---\ntags: [{a: bad}]\n---\n正文')]) {
      assert.equal((await post('/api/import',{name:'bad.md',data:content.toString('base64')})).status,400);
    }
  });
  await t.test('external page/config edits invalidate a full workspace revision',async()=>{
    fs.appendFileSync(path.join(f.root,'source/about/index.md'),'\n外部修改');
    assert.equal((await post('/api/workspace/save',data)).status,409);
  });
});

test('Word imports retain headings and tables; image upload failure prevents a draft result',async t=>{
  const f=fixture(t);
  const zip=new JSZip();
  zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Word 测试标题</w:t></w:r></w:p><w:p><w:r><w:t>这里是导入的正文。</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格内容</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>');
  const workspace=createWorkspace({...f,sanitizeRegistry:value=>value,uploadImages:async()=>[{error:'offline'}]});
  const result=await workspace.importDocument({name:'sample.docx',data:await zip.generateAsync({type:'base64'})});
  assert.equal(result.entry.title,'Word 测试标题');assert.match(result.article.body,/这里是导入的正文/);assert.match(result.article.body,/<table>/);assert.match(result.article.body,/表格内容/);
  await assert.rejects(workspace.upload([{name:'image.png',data:Buffer.from('image').toString('base64')}]),/未全部成功/);
  assert.equal(fs.readdirSync(f.postsRoot).length,2);
});

test('preview blocks active content and scalar edits preserve unrelated configuration',()=>{
  const html=preview('## Heading\n<script>parent.x=1</script>');
  assert.match(html,/default-src 'none'/);assert.match(html,/form-action 'none'/);assert.match(html,/<h2/);
  const output=updateScalars('# header\ntitle: |\n  long\n  title\nurl: https://example.com\n',{title:'新的标题: #1'});
  assert.deepEqual(yaml.load(output),{title:'新的标题: #1',url:'https://example.com'});assert.ok(output.startsWith('# header'));
});

test('Giscus does not override an explicit article or page comment opt-out',()=>{
  const filters = {};
  const hexo = { extend:{ filter:{register:(name,callback)=>{filters[name]=callback;}} },
    locals:{get:()=>({comments:{enabled:true,surfaces:{posts:true,about:true,media:true,home:false}}})} };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../scripts/giscus-comments.js'),'utf8'),{hexo});
  for (const page of [{layout:'post',comments:false},{type:'about',comments:false},{type:'media',comments:false}]) {
    assert.equal(filters.template_locals({page}).page.comments,false);
  }
  assert.equal(filters.template_locals({page:{layout:'post'}}).page.comments,true);
});
