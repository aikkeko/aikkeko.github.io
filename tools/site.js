'use strict';
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { execFileSync } = require('child_process');
const { setTimeout: wait } = require('timers/promises');
const yaml = require('js-yaml');
const { validate } = require('./validate-build');
const { checkPages } = require('./check-pages');
const { acquire } = require('../scripts/build-guard');
const root = path.resolve(__dirname, '..');
const git = (args, cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const run = (file, args, cwd = root) => execFileSync(file, args, {
  cwd, stdio: 'inherit', env: { ...process.env, BLOG_BUILD_PID: String(process.pid) }
});
const inputs = ['_config*.yml', 'source', 'themes/next', 'scripts', 'tools', 'content-pipeline',
  'site-version.json', 'package.json', 'package-lock.json'];

function digest(dir, files) {
  const hash = createHash('sha256');
  for (const name of files.sort()) {
    const content = fs.readFileSync(path.join(dir, name));
    hash.update(JSON.stringify([name, content.length])).update(content);
  }
  return hash.digest('hex');
}

function sourceState(dir) {
  const files = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...inputs], dir)
    .split('\0').filter(name => name && fs.existsSync(path.join(dir, name)));
  return {
    sourceCommit: git(['rev-parse', 'HEAD'], dir),
    sourceDirty: Boolean(git(['status', '--porcelain', '--', ...inputs], dir)),
    sourceHash: digest(dir, files)
  };
}

function assertSource(dir, expected) {
  const current = sourceState(dir);
  if (current.sourceHash !== expected.sourceHash || current.sourceCommit !== expected.sourceCommit ||
      current.sourceDirty !== expected.sourceDirty) throw new Error('Source changed during the build. Rebuild before deploying.');
}

function build() {
  const config = yaml.load(fs.readFileSync(path.join(root, '_config.yml'), 'utf8'));
  // Hexo clean follows public_dir. Do not let it delete a different directory.
  if (path.resolve(root, config.public_dir || 'public') !== path.join(root, 'public')) {
    throw new Error('This project builds and validates only the public/ directory. Check public_dir.');
  }
  run(process.execPath, ['tools/sync-version.js']);
  run(process.execPath, ['content-pipeline/sync-metadata.js']);
  const source = sourceState(root);
  const release = JSON.parse(fs.readFileSync(path.join(root, 'site-version.json'), 'utf8'));
  const info = { version: release.version, cache: release.cache, ...source, builtAt: new Date().toISOString() };
  fs.rmSync(path.join(root, '.content-backups/hexo/routes.json'), { force: true });
  run(process.execPath, ['node_modules/hexo/bin/hexo', 'clean']);
  run(process.execPath, ['node_modules/hexo/bin/hexo', 'generate', '--bail']);
  assertSource(root, source);
  fs.writeFileSync(path.join(root, 'public/build-info.json'), JSON.stringify(info, null, 2));
  validate(root);
  checkPages(root);
  return info;
}

function deploymentTarget(config) {
  const { repository, branch } = config.deploy || {};
  if (typeof repository !== 'string' || !/^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(repository)) {
    throw new Error('Only the configured GitHub HTTPS repository is supported');
  }
  if (typeof branch !== 'string' || !/^[\w/.-]+$/.test(branch) || branch === 'master') {
    throw new Error('Expected a static branch separate from master');
  }
  git(['check-ref-format', '--branch', branch]);
  return { repository, branch, repo: repository.replace('https://github.com/', '').replace(/\.git$/, '') };
}

// Check the exact files that will be copied. Never allow local credentials,
// the content manager, git metadata or symlinks to reach the Pages branch.
function bundle(dir) {
  const files = [];
  function visit(relative) {
    for (const item of fs.readdirSync(path.join(dir, relative), { withFileTypes: true })) {
      const name = path.posix.join(relative, item.name);
      if (/^(?:\.git|\.env(?:\..*)?|\.content-backups|content-manager)$/i.test(item.name) || item.isSymbolicLink()) {
        throw new Error(`Private or linked file in public/: ${name}`);
      }
      if (item.isDirectory()) visit(name);
      else if (item.isFile()) files.push(name);
      else throw new Error(`Unexpected file in public/: ${name}`);
    }
  }
  visit('');
  return { files, hash: digest(dir, files) };
}

function prepareStage(publicRoot, stage) {
  const { files, hash } = bundle(publicRoot);
  const cname = path.join(stage, 'CNAME');
  const retained = fs.existsSync(cname) && fs.lstatSync(cname).isFile() ? fs.readFileSync(cname) : null;
  for (const entry of fs.readdirSync(stage)) {
    if (entry !== '.git') fs.rmSync(path.join(stage, entry), { recursive: true, force: true });
  }
  for (const file of files) {
    const target = path.join(stage, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(publicRoot, file), target);
  }
  if (digest(stage, files) !== hash) throw new Error('Public files changed during staging');
  fs.writeFileSync(path.join(stage, '.nojekyll'), '');
  if (retained && !fs.existsSync(cname)) fs.writeFileSync(cname, retained);
  return { files: files.length, publicHash: hash };
}

function publish(target, info, dryRun) {
  const { repository, branch, repo } = target;
  const stage = fs.mkdtempSync(path.join(root, '.deploy-safe-'));
  try {
    if (!dryRun) run('git', ['clone', '--depth', '1', '--single-branch', '--branch', branch, repository, stage]);
    const manifest = prepareStage(path.join(root, 'public'), stage);
    assertSource(root, info);
    console.log(`Prepared ${manifest.files} public files (${manifest.publicHash}) for ${repo}/${branch}.`);
    if (dryRun) {
      console.log('Offline dry run passed. No remote access or push.');
      return;
    }
    const previous = git(['rev-parse', 'HEAD'], stage);
    run('git', ['-c', 'core.autocrlf=false', 'add', '-A', '-f'], stage);
    if (!git(['status', '--porcelain'], stage)) { console.log('No deployment changes.'); return; }
    run('git', ['commit', '-m', `Deploy ${info.version} from ${info.sourceCommit.slice(0, 12)}`], stage);
    const sha = git(['rev-parse', 'HEAD'], stage);
    const record = { ...target, previous, sha, ...info, ...manifest };
    console.log(`Previous static commit: ${previous}. Proposed commit: ${sha}.`);
    recordStatus(record, 'prepared');
    // A concurrent publisher must fail safely. Never rewrite remote history.
    run('git', ['push', 'origin', `HEAD:refs/heads/${branch}`], stage);
    recordStatus(record, 'pushed');
    console.log(`Pushed ${sha}. Checking GitHub Pages workflow…`);
    return record;
  } finally {
    if (path.dirname(stage) === root && path.basename(stage).startsWith('.deploy-safe-')) {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
}

function recordStatus(record, status, details = '') {
  const dir = path.join(root, '.content-backups', 'deployments');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, record.sha + '.json'), JSON.stringify({
    ...record, status, details, checkedAt: new Date().toISOString()
  }, null, 2));
}

function findPagesRun(runs, { branch, sha }) {
  return runs.filter(run => run.head_sha === sha && run.head_branch === branch &&
    (/^pages build and deployment$/i.test(run.name) || /\bpages\b/i.test(run.name)))
    .sort((a, b) => b.id - a.id)[0];
}

async function verifyPages(record, request = fetch, sleep = wait) {
  const { repo, sha } = record;
  const actions = `https://github.com/${repo}/actions`;
  let reason = 'Pages is still pending';
  for (let attempt = 0; attempt < 30; attempt++) {
    if (attempt) await sleep(15000);
    let response;
    try {
      response = await request(`https://api.github.com/repos/${repo}/actions/runs?head_sha=${sha}`, {
        headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000)
      });
    } catch (error) {
      reason = error.message;
      continue;
    }
    if (!response.ok) {
      reason = `GitHub returned HTTP ${response.status}`;
      if (response.status >= 500) continue;
      break;
    }
    const pages = findPagesRun((await response.json()).workflow_runs || [], record);
    if (pages?.status === 'completed') {
      if (pages.conclusion !== 'success') throw new Error(`Pages ${pages.conclusion}: ${pages.html_url}`);
      return pages.html_url;
    }
    reason = 'Pages is still pending';
  }
  throw new Error(`${reason}. Check ${actions}`);
}

async function main([command = 'build', ...flags]) {
  if (!['build', 'deploy'].includes(command) || flags.some(flag => flag !== '--dry-run' || command !== 'deploy')) {
    throw new Error('Usage: node tools/site.js build | deploy [--dry-run]');
  }
  const release = acquire(root, 'build');
  let deployment;
  try {
    const info = build();
    if (command === 'deploy') {
      const config = yaml.load(fs.readFileSync(path.join(root, '_config.yml'), 'utf8'));
      deployment = publish(deploymentTarget(config), info, flags.includes('--dry-run'));
    }
  } finally {
    release();
  }
  if (!deployment) return;
  try {
    const url = await verifyPages(deployment);
    recordStatus(deployment, 'success', url);
    console.log(`Pages deployed successfully: ${url}`);
  } catch (error) {
    recordStatus(deployment, 'unverified', error.message);
    throw new Error(`Push succeeded (${deployment.sha}, previous ${deployment.previous}). ${error.message}`);
  }
}

module.exports = { sourceState, assertSource, deploymentTarget, prepareStage, findPagesRun, verifyPages };
if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
