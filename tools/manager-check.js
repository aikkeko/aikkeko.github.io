'use strict';
// Exercise the real manager against an isolated copy of the site's content.
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert/strict');
const http = require('http');
const { spawn } = require('child_process');
const { launchBrowser, delay } = require('./lib/browser-test');
const root = path.resolve(__dirname, '..');
async function main() {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'aike-manager-browser-'));
  const artifacts = path.join(root, 'artifacts/visual-regression/manager');
  fs.mkdirSync(artifacts, { recursive: true });
  fs.mkdirSync(path.join(fixture, 'source/_data'), { recursive: true });
  fs.cpSync(path.join(root,'source/_posts'), path.join(fixture,'source/_posts'), { recursive: true });
  for (const file of ['_config.yml', 'site-version.json', 'source/_data/archive.yml', 'source/_data/comments.yml']) fs.copyFileSync(path.join(root,file),path.join(fixture,file));
  for (const entry of fs.readdirSync(path.join(root,'source'),{withFileTypes:true})) {
    const file=path.join(root,'source',entry.name,'index.md');
    if (!entry.isDirectory() || !fs.existsSync(file)) continue;
    fs.mkdirSync(path.join(fixture,'source',entry.name),{recursive:true});
    fs.copyFileSync(file,path.join(fixture,'source',entry.name,'index.md'));
  }
  const probe=http.createServer(); await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port; await new Promise(resolve=>probe.close(resolve));
  const child=spawn(process.execPath,['content-manager/server.js','--no-open'],{cwd:root,env:{...process.env,CONTENT_MANAGER_ROOT:fixture,CONTENT_MANAGER_PORT:String(port)},windowsHide:true,stdio:'pipe'});
  let output='';child.stderr.on('data',data=>{output+=data;});
  let browser;
  try {
    const base=`http://127.0.0.1:${port}`;
    for(let i=0;i<60;i++){try{await fetch(base+'/api/health');break;}catch{await delay(100);}}
    browser=await launchBrowser();
    // Keep editor checks offline even if a document refers to the live blog.
    await browser.call('Network.setBlockedURLs', { urls: ['https://*', 'http://localhost:4002/*'] });
    await browser.viewport(1440,960);await browser.navigate(base+'/');
    async function until(expression) { for(let i=0;i<100;i++){if(await browser.evaluate(expression))return;await delay(100);}throw new Error('Timed out: '+expression); }
    await until('!!document.querySelector("#body")');
    const initial=await(await fetch(base+'/api/workspace')).json();
    assert.equal(await browser.evaluate('document.querySelector("#article-count").textContent'),String(initial.articles.length));
    await browser.screenshot(path.join(artifacts,'desktop.png'));
    const report=[];
    for(const width of [320,390,768,1440]) {
      await browser.viewport(width,900);
      for(const mode of ['articles','pages','media','settings']) {
        await browser.evaluate(`document.querySelector('[data-mode="${mode}"]').click()`);
        await delay(50);
        const size=await browser.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,form:!document.querySelector("#form").hidden})');
        assert.ok(size.scroll<=size.width+1,`${mode} overflows at ${width}: ${JSON.stringify(size)}`);assert.ok(size.form);
        report.push({width,mode,overflow:false});
      }
      if(width===390)await browser.screenshot(path.join(artifacts,'mobile-settings.png'));
    }
    await browser.viewport(1440,960);
    await browser.evaluate('document.querySelector(\'[data-mode="articles"]\').click()');
    const originalKey=await browser.evaluate('document.querySelector(".record.active").dataset.key');
    const originalBody=initial.articles.find(item=>item.key===originalKey).body;
    assert.equal(await browser.evaluate('document.querySelector("#body").value'),originalBody.replace(/\r\n/g,'\n'));
    // Simulate a draft owned by another window using the previous manager version.
    await browser.evaluate(`localStorage.setItem('aike-echo-editor-draft-v1', JSON.stringify({key:state.key,mode:state.mode,data:state.data,savedAt:new Date().toISOString()}))`);
    await browser.evaluate('document.querySelector("#body").value += "\\n\\n## 浏览器测试章节\\n\\n测试正文"; document.querySelector("#body").dispatchEvent(new Event("input",{bubbles:true}));');
    await delay(850);
    assert.equal(await browser.evaluate('Object.keys(localStorage).filter(key=>key.startsWith("aike-echo-editor-draft-v2/")).length'),1);
    // A sandboxed iframe can have a separate network target from its parent.
    // Exercise Markdown rendering without relying on an author's remote images.
    await browser.evaluate(`(() => {
      const body = document.querySelector('#body');
      window.editedBody = body.value;
      body.value = '## 浏览器测试章节\\n\\n测试正文';
      body.dispatchEvent(new Event('input', { bubbles: true }));
      const frame = document.querySelector('#preview');
      frame.addEventListener('load', () => {
        if (frame.srcdoc.includes('浏览器测试章节')) frame.dataset.testLoaded = 'yes';
      });
      document.querySelector('[data-view="split"]').click();
    })()`);
    await until('document.querySelector("#preview").srcdoc.includes("浏览器测试章节")');
    assert.equal(await browser.evaluate('document.querySelector("#preview").getAttribute("sandbox")'),'');
    // A sandboxed frame need not have a separate DevTools target.
    await until('document.querySelector("#preview").dataset.testLoaded === "yes"');
    assert.ok(await browser.evaluate('document.querySelector("#preview").srcdoc.includes("<h2")'));
    await browser.screenshot(path.join(artifacts,'editing.png'));
    await browser.evaluate(`(() => {
      document.querySelector('[data-view="edit"]').click();
      const body = document.querySelector('#body');
      body.value = window.editedBody;
      body.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await browser.evaluate('document.querySelector("#save").click()');
    await until('document.querySelector("#status").textContent.startsWith("已保存到项目")');
    const edited=await(await fetch(base+'/api/workspace')).json();
    assert.equal(edited.articles.find(item=>item.key===originalKey).body.replace(/\r\n/g,'\n'),originalBody.replace(/\r\n/g,'\n') + '\n\n## 浏览器测试章节\n\n测试正文');
    assert.equal(await browser.evaluate('Object.keys(localStorage).filter(key=>key.startsWith("aike-echo-editor-draft-v2/")).length'),0);
    assert.equal(await browser.evaluate('JSON.parse(localStorage.getItem("aike-echo-editor-draft-v1")).data.revision'),initial.revision);
    // Import through the actual file input, then save and verify the resulting project file.
    await browser.evaluate(`document.querySelector('#import-open').click();const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify('---\ntitle: 浏览器导入\ntags: [文学]\n---\n## 导入章节\n\n导入正文')}],'import.md',{type:'text/markdown'}));document.querySelector('#import-files').files=transfer.files;document.querySelector('#import-files').dispatchEvent(new Event('change',{bubbles:true}));`);
    await until('document.querySelector("#import-results").textContent.includes("已导入草稿")');
    await browser.evaluate('document.querySelector("#import-close").click();document.querySelector("#save").click()');
    await until('document.querySelector("#status").textContent.startsWith("已保存到项目")');
    let snapshot=await(await fetch(base+'/api/workspace')).json();
    assert.equal(snapshot.articles.length,initial.articles.length+1);
    assert.ok(snapshot.articles.some(item=>snapshot.registry.articles[item.key].title==='浏览器导入' && item.body.includes('导入正文')));
    // Exercise recovery across a reload, including beforeunload handling.
    await browser.evaluate('document.querySelector("#body").value += "\\n恢复草稿测试";document.querySelector("#body").dispatchEvent(new Event("input",{bubbles:true}));');
    await delay(850);
    await browser.evaluate('window.onbeforeunload=null;location.reload()');
    await delay(1000);
    await until('!document.querySelector("#draft-notice").hidden');
    assert.equal(await browser.evaluate('document.querySelector("#draft-list").options.length'),2);
    await browser.evaluate('document.querySelector("#restore-draft").click()');
    await until('document.querySelector("#body").value.includes("恢复草稿测试")');
    await browser.evaluate('document.querySelector("#save").click()');
    await until('document.querySelector("#status").textContent.startsWith("已保存到项目")');
    assert.deepEqual(browser.errors,[]);
    report.push({bodySave:true,importSave:true,draftRecovery:true,sandboxPreview:true,consoleErrors:0});
    fs.writeFileSync(path.join(artifacts,'report.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify({checks:report.length,artifacts,passed:true}));
  } finally {
    if(browser)await browser.close();child.kill();if(child.exitCode===null)await new Promise(resolve=>child.once('exit',resolve));
    if(path.dirname(fixture)===os.tmpdir() && path.basename(fixture).startsWith('aike-manager-browser-'))fs.rmSync(fixture,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
