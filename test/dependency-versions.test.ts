import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

type Lockfile = { packages: Record<string, { version?: string }> }

const lockfile: Lockfile = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))

const firstPatchedVersions = {
    'ip-address': '10.7.4',
    'lodash': '4.17.24',
    'mongodb': '7.8.0',
    'undici': '6.29.1',
    'ws': '8.22.3'
}

const isAtLeast = (version: string, minimum: string): boolean =>
    version.localeCompare(minimum, 'en', { numeric: true }) >= 0

for (const [name, minimum] of Object.entries(firstPatchedVersions)) {
    test(`locks ${name} to a version without known high or critical vulnerabilities`, () => {
        const versions = Object.entries(lockfile.packages)
            .filter(([path]) => path.endsWith(`node_modules/${name}`))
            .map(([, { version }]) => version ?? '')

        for (const version of versions) {
            assert.ok(isAtLeast(version, minimum), `${name} ${version} is older than ${minimum}`)
        }
    })
}
