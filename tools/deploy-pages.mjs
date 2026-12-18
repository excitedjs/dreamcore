import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'

const skipBuild = process.argv.includes('--skip-build')
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, {stdio: 'inherit', ...opts})
const read = (cmd, args) => execFileSync(cmd, args, {encoding: 'utf8'}).trim()

if (!skipBuild) run(process.execPath, ['tools/build.mjs', '--web'])

const distDir = path.resolve('dist/web')
if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw Error('dist/web/index.html is missing; run npm run build:web first')
}

const remoteUrl = read('git', ['remote', 'get-url', 'origin'])
const headSha = read('git', ['rev-parse', '--short', 'HEAD'])
const authorName = (() => { try { return read('git', ['config', 'user.name']) } catch { return 'dreamcore-bot' } })() || 'dreamcore-bot'
const authorEmail = (() => { try { return read('git', ['config', 'user.email']) } catch { return 'bot@users.noreply.github.com' } })() || 'bot@users.noreply.github.com'

const stage = path.resolve('work/.gh-pages-stage-' + process.pid)
fs.rmSync(stage, {recursive: true, force: true})
fs.cpSync(distDir, stage, {recursive: true})

try {
  const git = args => run('git', [
    '-c', 'filter.lfs.clean=',
    '-c', 'filter.lfs.smudge=',
    '-c', 'filter.lfs.process=',
    '-c', 'filter.lfs.required=false',
    '-c', `user.name=${authorName}`,
    '-c', `user.email=${authorEmail}`,
    ...args
  ], {cwd: stage})
  git(['init', '-b', 'gh-pages'])
  git(['add', '-A'])
  git(['commit', '-m', `Deploy GitHub Pages (${headSha})`])
  git(['push', '--force', remoteUrl, 'HEAD:refs/heads/gh-pages'])
  console.log('Deployed dist/web to gh-pages (' + headSha + ')')
} finally {
  fs.rmSync(stage, {recursive: true, force: true})
}
