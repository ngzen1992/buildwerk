import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { promisify } from 'node:util'

const script = join(import.meta.dirname, 'buildwerk.mjs')
const root = mkdtempSync(join(tmpdir(), 'buildwerk-test-'))
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }))

writeFileSync(join(root, 'gitconfig'), '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n')
const env = { ...process.env, GIT_CONFIG_GLOBAL: join(root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', CI: '' }

let count = 0
let home
let repo

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim()
const write = (dir, name, text) => writeFileSync(join(dir, name), text)
const commit = (dir, message) => { git(dir, 'add', '-A'); git(dir, 'commit', '-qm', message) }

function bw(cwd, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' })
  return { code: status, out: stdout + stderr }
}
function ok(cwd, ...args) {
  const result = bw(cwd, ...args)
  assert.equal(result.code, 0, result.out)
  return result.out.trim()
}
function refuses(pattern, cwd, ...args) {
  const result = bw(cwd, ...args)
  assert.equal(result.code, 1, result.out)
  assert.match(result.out, pattern)
}

const itemFile = (id) => join(repo, '.git', 'buildwerk', 'items', id, 'item.json')
function edit(id, changes) {
  writeFileSync(itemFile(id), JSON.stringify({ ...JSON.parse(readFileSync(itemFile(id), 'utf8')), ...changes }))
}
const changeId = (id) => ok(repo, 'show', id).match(/Change id: +(\w+)/)[1]
const proved = (id) => [...ok(repo, 'show', id).matchAll(/^ {2}\[(.)\]/gm)].map(([, mark]) => mark === 'x')

// An item on its own branch with one criterion of each kind, both proved.
function provedItem() {
  const id = ok(repo, 'new', 'Add a feature')
  git(repo, 'switch', '-qc', 'feature')
  write(repo, 'feature.txt', '1\n')
  ok(repo, 'run')
  const criteria = [{ text: 'It works', check: 'unit' }, { text: 'It looks right', seen: null }]
  edit(id, { branch: 'feature', criteria })
  criteria[1].seen = { who: 'owner', what: 'Looked at it', change: changeId(id) }
  edit(id, { criteria })
  assert.deepEqual(proved(id), [true, true])
  return id
}

beforeEach(() => {
  home = join(root, String(++count))
  repo = join(home, 'repo')
  mkdirSync(join(repo, '.buildwerk'), { recursive: true })
  git(repo, 'init', '-q')
  write(repo, '.buildwerk/checks.json', '{ "unit": "exit 0" }')
  write(repo, 'code.txt', 'one\n')
  commit(repo, 'First')
})

test('any edit makes a proved criterion unproved, and undoing it proves it again', () => {
  const id = provedItem()
  const edits = {
    'feature.txt': ['1\n', '2\n'], // same size, so only the content gives it away
    'code.txt': ['one\n', 'two\n'],
    '.buildwerk/checks.json': ['{ "unit": "exit 0" }', '{ "unit": "exit  0" }'],
  }
  for (const [file, [original, changed]] of Object.entries(edits)) {
    write(repo, file, changed)
    assert.deepEqual(proved(id), [false, false], file)
    write(repo, file, original)
    assert.deepEqual(proved(id), [true, true], file)
  }
})

test('an edit made just after staging a file still counts', () => {
  const id = provedItem()
  // Same size and same second as the staged version, so git has to look inside the file.
  const file = join(repo, 'feature.txt')
  const second = Math.floor(Date.now() / 1000) - 60
  git(repo, 'config', 'core.trustctime', 'false')
  utimesSync(file, second, second)
  git(repo, 'add', '-A')
  utimesSync(join(repo, '.git', 'index'), second, second)
  ok(repo, 'run')
  write(repo, 'feature.txt', '2\n')
  utimesSync(file, second, second)
  assert.deepEqual(proved(id), [false, false])
})

test('another item merging leaves a look proved, but not a check', () => {
  const id = provedItem()
  commit(repo, 'Feature')
  git(repo, 'switch', '-q', 'main')
  write(repo, 'other.txt', 'other\n')
  commit(repo, 'Other item')
  git(repo, 'switch', '-q', 'feature')
  git(repo, 'merge', '-q', 'main', '-m', 'Update')
  assert.deepEqual(proved(id), [false, true])
  ok(repo, 'run')
  ok(repo, 'done', id)
})

test('only the latest run counts', () => {
  const id = provedItem()
  const runs = join(repo, '.git', 'buildwerk', 'runs.jsonl')
  const last = JSON.parse(readFileSync(runs, 'utf8').trim().split('\n').at(-1))
  appendFileSync(runs, `${JSON.stringify({ ...last, exit: 1 })}\n`)
  assert.deepEqual(proved(id), [false, true])
  ok(repo, 'run')
  assert.deepEqual(proved(id), [true, true])
  appendFileSync(runs, '{"check":"unit"\n') // unreadable, so it might have been a failure
  assert.deepEqual(proved(id), [false, true])
  refuses(/runs\.jsonl line \d+ can't be read/, repo, 'status')
})

test('done refuses unfinished work', () => {
  const id = provedItem()
  const { criteria } = JSON.parse(readFileSync(itemFile(id), 'utf8'))
  edit(id, { criteria: [] })
  refuses(/no criteria/, repo, 'done', id)
  edit(id, { criteria: [criteria[0], { text: 'Not seen', seen: null }] })
  refuses(/Not seen\s+nobody has looked/, repo, 'done', id)
  edit(id, { criteria: [{ text: 'Gone', check: 'missing' }] })
  refuses(/"missing" isn't in checks\.json/, repo, 'done', id)
  edit(id, { criteria })
  commit(repo, 'Feature')
  git(repo, 'switch', '-q', 'main')
  refuses(/check out feature/, repo, 'done', id)
  git(repo, 'switch', '-q', 'feature')
  ok(repo, 'done', id)
  const item = JSON.parse(readFileSync(itemFile(id), 'utf8'))
  assert.equal(item.status, 'done')
  assert.equal(item.fingerprint, git(repo, 'rev-parse', 'HEAD^{tree}'))
})

test('twenty commands at once, from two worktrees, lose nothing', async () => {
  const other = join(home, 'other')
  git(repo, 'worktree', 'add', '-q', other)
  const start = promisify(execFile)
  await Promise.all(Array.from({ length: 20 }, (_, i) =>
    start(process.execPath, [script, ...(i % 4 < 2 ? ['new', 'Same title'] : ['run'])], { cwd: i % 2 ? repo : other, env })))
  const files = git(repo, 'ls-tree', '-r', '--name-only', 'buildwerk/records').split('\n')
  assert.equal(files.filter((file) => file.endsWith('item.json')).length, 10)
  assert.equal(files.filter((file) => file.endsWith('notes.md')).length, 10)
  assert.equal(git(repo, 'show', 'buildwerk/records:runs.jsonl').split('\n').length, 10)
  assert.equal(git(join(repo, '.git', 'buildwerk'), 'status', '--porcelain'), '')
})

// Git writes every commit message to the same file, so another command can empty it just before it's read.
test('a commit message emptied by another command is tried again', () => {
  ok(repo, 'status')
  const hooks = join(repo, '.git', 'buildwerk', 'no-hooks') // where the script tells git to look
  mkdirSync(hooks)
  const hook = join(hooks, 'prepare-commit-msg')
  writeFileSync(hook, '#!/bin/sh\n[ -e "$0.used" ] || { : > "$0.used"; : > "$1"; }\n', { mode: 0o755 })
  const id = ok(repo, 'new', 'First')
  readFileSync(`${hook}.used`) // the hook did run
  assert.match(git(repo, 'ls-tree', '-r', '--name-only', 'buildwerk/records'), new RegExp(id))
})

test('status shows broken, hand-closed and overdue items', () => {
  const broken = ok(repo, 'new', 'Broken')
  const badDate = ok(repo, 'new', 'Bad date')
  const closed = ok(repo, 'new', 'Closed by hand')
  const both = ok(repo, 'new', 'Both kinds')
  writeFileSync(itemFile(broken), '{ "title": ')
  edit(badDate, { due: '2026-02-30' })
  edit(closed, { status: 'done' })
  edit(both, { branch: 'x', criteria: [{ text: 'a', check: 'unit', seen: null }] })
  const { code, out } = bw(repo, 'status')
  assert.equal(code, 1)
  assert.match(out, new RegExp(`${broken}: item\\.json can't be read`))
  assert.match(out, new RegExp(`${badDate}: due "2026-02-30"`))
  assert.match(out, new RegExp(`${closed}: marked done by hand`))
  assert.match(out, new RegExp(`${both}: criterion 1 needs exactly one`))
})

test('an item is overdue from its due date', () => {
  const id = ok(repo, 'new', 'Clean up')
  ok(repo, 'status')
  const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10) }
  edit(id, { due: day(1) })
  ok(repo, 'status')
  edit(id, { due: day(0) })
  refuses(/Overdue\n.*Clean up/, repo, 'status')
})

test('a check that writes files does not count', () => {
  write(repo, '.buildwerk/checks.json', JSON.stringify({ unit: 'echo x> stray.txt' }))
  refuses(/doesn't count[^]*stray\.txt/, repo, 'run')
  assert.equal(readdirSync(join(repo, '.git', 'buildwerk')).includes('runs.jsonl'), false)
})

test('run fails when a check fails or there are none, and records nothing in CI', () => {
  write(repo, '.buildwerk/checks.json', '{ "unit": "exit 3", "lint": "exit 0" }')
  const ci = spawnSync(process.execPath, [script, 'run'], { cwd: repo, env: { ...env, CI: 'true' }, encoding: 'utf8' })
  assert.equal(ci.status, 1)
  assert.equal(git(repo, 'branch', '--list', 'buildwerk/records'), '')
  refuses(/Failed: unit/, repo, 'run')
  ok(repo, 'run', 'lint')
  write(repo, '.buildwerk/checks.json', '{}')
  refuses(/no checks/, repo, 'run')
})

test('records are pushed only after the first push by hand, and a new clone uses them', () => {
  const hub = join(home, 'hub.git')
  git(home, 'init', '-q', '--bare', hub)
  git(repo, 'remote', 'add', 'origin', hub)
  git(repo, 'push', '-q', '-u', 'origin', 'main')
  ok(repo, 'new', 'First')
  assert.match(ok(repo, 'status'), /never been pushed/)
  assert.equal(git(hub, 'branch', '--list', 'buildwerk/records'), '')

  git(repo, 'push', '-q', '-u', 'origin', 'buildwerk/records')
  for (const message of git(repo, 'log', '--format=%B%x00', 'buildwerk/records').split('\0').filter((text) => text.trim())) assert.match(message, /\[skip ci\]/)
  const second = ok(repo, 'new', 'Second')
  assert.match(git(hub, 'ls-tree', '-r', '--name-only', 'buildwerk/records'), new RegExp(second))

  const clone = join(home, 'clone')
  git(home, 'clone', '-q', '--single-branch', hub, clone)
  assert.match(ok(clone, 'status'), /First[^]*Second/)
  const third = ok(clone, 'new', 'Third')
  assert.match(git(hub, 'ls-tree', '-r', '--name-only', 'buildwerk/records'), new RegExp(third))

  renameSync(hub, `${hub}.gone`)
  const offline = bw(clone, 'new', 'Offline')
  assert.equal(offline.code, 0)
  assert.match(offline.out, /Warning: .*couldn't be pushed/)
  assert.match(ok(clone, 'status'), /1 commit not pushed/)
})

test('a copied or moved project keeps to its own records', () => {
  ok(repo, 'new', 'Shared')
  const copy = join(home, 'copy')
  cpSync(repo, copy, { recursive: true })
  ok(copy, 'new', 'Only in the copy')
  assert.doesNotMatch(git(repo, 'ls-tree', '-r', '--name-only', 'buildwerk/records'), /only-in-the-copy/)
  assert.doesNotMatch(ok(repo, 'status'), /Only in the copy/)
  const moved = join(home, 'moved')
  renameSync(repo, moved)
  assert.match(ok(moved, 'status'), /Shared/)
})
