'use strict';
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const root = path.resolve(__dirname, '..');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function health() {
  try { return await (await fetch('http://127.0.0.1:4173/api/health', { signal: AbortSignal.timeout(1500) })).json(); }
  catch { return null; }
}
async function occupied(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(true));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(false)));
  });
}
function launch(args, name) {
  const logs = path.join(root, '.content-backups', 'services');
  fs.mkdirSync(logs, { recursive: true });
  const output = fs.openSync(path.join(logs, `${name}.log`), 'a');
  const child = spawn(process.execPath, args, { cwd: root, detached: true, windowsHide: true, stdio: ['ignore', output, output] });
  child.once('error', error => console.error(error.message));
  child.unref(); fs.closeSync(output);
}
async function main() {
  if (!fs.existsSync(path.join(root, 'node_modules/hexo/bin/hexo'))) throw new Error('Run npm install in the blog folder first.');
  let manager = await health();
  if (manager && (manager.application !== 'aike-echo-manager' || path.resolve(manager.root || '.') !== root)) throw new Error('Port 4173 belongs to another application/project. Close it first.');
  if (!manager) {
    if (await occupied(4173)) throw new Error('Port 4173 is occupied. Close the older manager or other application first.');
    launch(['content-manager/server.js', '--no-open'], 'manager');
    for (let i = 0; i < 40 && !manager; i++) { await wait(250); manager = await health(); }
    if (!manager) throw new Error('Manager startup failed. Check .content-backups/services/manager.log.');
  }
  if (!(await occupied(4002))) {
    launch(['node_modules/hexo/bin/hexo', 'server', '-p', '4002'], 'preview');
  }
  const url = 'http://127.0.0.1:4173/';
  if (!process.argv.includes('--no-open')) {
    const command = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    const child = spawn(command[0], command[1], { detached: true, windowsHide: true, stdio: 'ignore' });
    child.on('error', error => console.error(error.message)); child.unref();
  }
  console.log(`Content studio: ${url}\nWebsite preview: http://localhost:4002/`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
