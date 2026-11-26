import { describe, expect, it } from 'vitest'
import { ApiError, call } from '../api'
import { ipcError, stubApi } from './api'

describe('stubApi', () => {
  it('runs in a DOM and serves stubbed channels, recording each call', async () => {
    expect(typeof document.createElement).toBe('function')
    const api = stubApi({ 'cards:get': (id) => ({ id }) })
    await expect(call('cards:get', 'c1')).resolves.toEqual({ id: 'c1' })
    expect(api.calls).toEqual([{ channel: 'cards:get', args: ['c1'] }])
    expect(api.callsTo('cards:get')).toEqual([['c1']])
  })

  it('starts each test without the previous stub', () => {
    expect(window.api).toBeUndefined()
  })

  it('rethrows main-process errors and fails unstubbed channels loudly', async () => {
    stubApi({ 'cards:get': () => ipcError('nope', 'some_code') })
    await expect(call('cards:get', 'c1')).rejects.toMatchObject({ message: 'nope', code: 'some_code' })
    await expect(call('decks:stats')).rejects.toBeInstanceOf(ApiError)
    await expect(call('decks:stats')).rejects.toThrow('No window.api stub for decks:stats')
  })

  it('lets a throwing handler simulate a transport failure, not an ApiError', async () => {
    const lost = new Error('IPC channel closed')
    stubApi({ 'cards:get': () => { throw lost } })
    await expect(call('cards:get', 'c1')).rejects.toBe(lost)
  })

  it('delivers emitted events to listeners until they unsubscribe', () => {
    const api = stubApi()
    const seen: unknown[] = []
    const off = window.api.on('cards:changed', (p) => seen.push(p))
    api.emit('cards:changed', 1)
    off()
    api.emit('cards:changed', 2)
    expect(seen).toEqual([1])
  })
})
