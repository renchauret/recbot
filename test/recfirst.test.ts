import { test } from 'node:test'
import assert from 'node:assert/strict'
import { commands } from '../commands/commands.ts'
import { recfirst } from '../commands/commands/recfirst.ts'
import { addRecFirst } from '../commands/utils.ts'

test('adds the rec ahead of the existing queue, keeping its order', () => {
    assert.deepEqual(addRecFirst(['first', 'second'], 'new'), ['new', 'first', 'second'])
})

test('adds the rec to an empty queue', () => {
    assert.deepEqual(addRecFirst([], 'new'), ['new'])
})

test('registers recfirst with a required recommendation option', () => {
    assert.equal(commands.get('recfirst'), recfirst)

    const { options } = recfirst.data.toJSON()
    assert.equal(options?.length, 1)
    assert.equal(options?.[0].name, 'recommendation')
    assert.equal(options?.[0].required, true)
})
