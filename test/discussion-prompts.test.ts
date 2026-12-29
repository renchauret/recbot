import { test } from 'node:test'
import assert from 'node:assert/strict'
import { discussionPrompts } from '../util/discussion-prompts.ts'

const prompts = discussionPrompts.map(prompt => prompt('Blue Train'))

test('every prompt names the rec', () => {
    assert.ok(prompts.length > 0)
    prompts.forEach(prompt => assert.match(prompt, /Blue Train/))
})

test('no prompt is listed twice', () => {
    assert.equal(new Set(prompts).size, prompts.length)
})

test('does not ask for a favorite track, which the poll already covers', () => {
    prompts.forEach(prompt => assert.doesNotMatch(prompt, /your favorite track/i))
})
