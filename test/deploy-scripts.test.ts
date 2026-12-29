import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SKILL = '.claude/skills/recbot-change'
const linuxOnly = { skip: process.platform !== 'linux', concurrency: true }
const READY_BOT = `console.log('Ready! Logged in as test')\nsetInterval(() => {}, 1000)\n`

const botPids = (root: string): number[] =>
    readdirSync('/proc').filter(name => /^\d+$/.test(name)).filter(pid => {
        try {
            return readlinkSync(`/proc/${pid}/cwd`) === root
                && readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')[2] === 'index.ts'
        } catch {
            return false
        }
    }).map(Number)

const executable = (path: string, body: string) => {
    writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`)
    chmodSync(path, 0o755)
}

const setUp = (t: TestContext, index = READY_BOT) => {
    const temp = realpathSync(mkdtempSync(join(tmpdir(), 'recbot-deploy-')))
    const root = join(temp, 'checkout')
    const bin = join(temp, 'bin')
    const calls = join(temp, 'calls')
    mkdirSync(root)
    mkdirSync(bin)
    writeFileSync(calls, '')

    const env: NodeJS.ProcessEnv = {
        PATH: `${bin}:${process.env.PATH}`,
        HOME: temp,
        XDG_STATE_HOME: join(temp, 'state'),
        RECBOT_READY_TIMEOUT: '5',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com'
    }
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, env, stdio: 'pipe' })

    executable(join(bin, 'npm'), [
        `echo "npm $*" >> '${calls}'`,
        `[ "$1" != "$FAIL_NPM" ] || exit 1`,
        `[ "$1" != start ] || '${process.execPath}' --experimental-strip-types index.ts`
    ].join('\n'))
    executable(join(bin, 'lxterminal'), [
        `echo lxterminal >> '${calls}'`,
        `for arg; do case "$arg" in --command=*) exec \${arg#--command=} ;; esac; done`
    ].join('\n'))

    cpSync(SKILL, join(root, SKILL), { recursive: true })
    writeFileSync(join(root, 'index.ts'), index)
    writeFileSync(join(root, 'package-lock.json'), '{}')
    git('init', '-q', '-b', 'main')
    git('add', '.')
    git('commit', '-qm', 'initial')
    git('clone', '-q', '--bare', '.', join(temp, 'origin.git'))
    git('remote', 'add', 'origin', join(temp, 'origin.git'))

    t.after(async () => {
        botPids(root).forEach(pid => process.kill(pid))
        await new Promise(resolve => setTimeout(resolve, 300))
        rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    })

    const startOldBot = () => new Promise<number>(resolve => {
        const child = spawn(process.execPath, ['--experimental-strip-types', 'index.ts'], { cwd: root })
        child.stdout.once('data', () => resolve(child.pid!))
    })
    const deploy = (extra: NodeJS.ProcessEnv = {}) => new Promise<{ code: number | null, output: string }>(resolve => {
        const child = spawn(join(root, SKILL, 'scripts/deploy.sh'), { env: { ...env, ...extra } })
        let output = ''
        child.stdout.on('data', chunk => output += chunk)
        child.stderr.on('data', chunk => output += chunk)
        child.on('close', code => resolve({ code, output }))
    })
    return { temp, root, git, deploy, startOldBot, calls: () => readFileSync(calls, 'utf8') }
}

test('deploy script', linuxOnly, async t => {
    await Promise.all([
        t.test('pulls main and replaces the running bot with exactly one new one', async t => {
            const { root, git, deploy, startOldBot, calls } = setUp(t)
            writeFileSync(join(root, 'new-file'), 'new')
            git('add', '.')
            git('commit', '-qm', 'merged change')
            git('push', '-q', 'origin', 'main')
            git('reset', '-q', '--hard', 'HEAD~1')
            const oldPid = await startOldBot()

            const { code, output } = await deploy()

            assert.equal(code, 0, output)
            assert.match(output, /DEPLOYED \w+ merged change/)
            assert.ok(existsSync(join(root, 'new-file')))
            const pids = botPids(root)
            assert.equal(pids.length, 1)
            assert.notEqual(pids[0], oldPid)
            assert.match(calls(), /npm ci/)
        }),
        t.test('restarts repeatedly, installing only when the lockfile changed', async t => {
            const { root, deploy, calls } = setUp(t)
            assert.equal((await deploy()).code, 0)
            const [first] = botPids(root)
            const { code, output } = await deploy()
            assert.equal(code, 0, output)
            assert.equal(calls().match(/npm ci/g)?.length, 1)
            assert.equal(botPids(root).length, 1)
            assert.notEqual(botPids(root)[0], first)
        }),
        ...['ci', 'test', 'run'].map(command =>
            t.test(`leaves the old bot running when npm ${command} fails`, async t => {
                const { root, deploy, startOldBot, calls } = setUp(t)
                const oldPid = await startOldBot()
                const { code, output } = await deploy({ FAIL_NPM: command })
                assert.equal(code, 1)
                assert.match(output, /old bot was not stopped/)
                assert.deepEqual(botPids(root), [oldPid])
                assert.doesNotMatch(calls(), /lxterminal/)
            })),
        t.test('refuses a checkout that is not on main', async t => {
            const { git, deploy, calls } = setUp(t)
            git('checkout', '-qb', 'feature')
            const { code, output } = await deploy()
            assert.equal(code, 1)
            assert.match(output, /not on main/)
            assert.equal(calls(), '')
        }),
        t.test('refuses a checkout with uncommitted changes and keeps them', async t => {
            const { root, deploy, calls } = setUp(t)
            writeFileSync(join(root, 'index.ts'), 'edited')
            const { code, output } = await deploy()
            assert.equal(code, 1)
            assert.match(output, /uncommitted changes/)
            assert.equal(readFileSync(join(root, 'index.ts'), 'utf8'), 'edited')
            assert.equal(calls(), '')
        }),
        t.test('reports a bot that crashes on startup', async t => {
            const { deploy } = setUp(t, `console.log('bad token')\nprocess.exit(1)\n`)
            const { code, output } = await deploy()
            assert.equal(code, 1)
            assert.match(output, /bad token/)
            assert.match(output, /recbot is not running/)
        })
    ])
})

const waitForMerge = (t: TestContext, gh: string) => {
    const temp = mkdtempSync(join(tmpdir(), 'recbot-wait-'))
    t.after(() => rmSync(temp, { recursive: true, force: true }))
    executable(join(temp, 'gh'), `echo call >> '${temp}/calls'\ncount=$(wc -l < '${temp}/calls')\n${gh}`)
    const result = spawnSync(join(SKILL, 'scripts/wait-for-merge.sh'), ['7'], {
        env: { PATH: `${temp}:${process.env.PATH}`, RECBOT_POLL_SECONDS: '0' },
        encoding: 'utf8',
        timeout: 20_000
    })
    return { code: result.status, output: result.stdout, calls: readFileSync(join(temp, 'calls'), 'utf8').trim().split('\n').length }
}

test('waits through open checks and network errors until the PR is merged', linuxOnly, t => {
    const { code, output, calls } = waitForMerge(t, 'case $count in 1) echo OPEN ;; 2) exit 1 ;; *) echo MERGED ;; esac')
    assert.equal(code, 0)
    assert.match(output, /PR #7 MERGED/)
    assert.equal(calls, 3)
})

test('ignores hints gh prints to stderr', linuxOnly, t => {
    const { code, output, calls } = waitForMerge(t, 'echo "hint: try something" >&2; [ $count = 1 ] && echo OPEN || echo MERGED')
    assert.equal(code, 0)
    assert.match(output, /PR #7 MERGED/)
    assert.equal(calls, 2)
})

test('reports a PR closed without merging', linuxOnly, t => {
    const { code, output } = waitForMerge(t, 'echo CLOSED')
    assert.equal(code, 2)
    assert.match(output, /CLOSED without merging/)
})

test('gives up when GitHub keeps failing', linuxOnly, t => {
    const { code, output, calls } = waitForMerge(t, 'echo "not logged in" >&2; exit 1')
    assert.equal(code, 3)
    assert.match(output, /not logged in/)
    assert.equal(calls, 30)
})
