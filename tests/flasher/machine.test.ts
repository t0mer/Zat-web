import { describe, expect, it } from 'vitest'
import {
  flasherReducer,
  initialFlasherState,
  type FlasherAction,
  type FlasherState,
  type FlasherStatus,
} from '../../src/flasher/machine'

const start = (mode: 'fresh' | 'update' = 'fresh'): FlasherAction => ({
  type: 'START',
  variant: 'receiver',
  version: '2026.12.0',
  mode,
})

const run = (actions: FlasherAction[], from: FlasherState = initialFlasherState()): FlasherState =>
  actions.reduce(flasherReducer, from)

/**
 * A state reached through real transitions. Steps are applied in order and the
 * walk stops at the first state equal to `status`. ERASED is a no-op outside
 * erasing, so it is safe to apply in update mode.
 */
function stateIn(status: FlasherStatus, mode: 'fresh' | 'update' = 'fresh'): FlasherState {
  if (status === 'idle') return initialFlasherState()
  if (status === 'error') {
    return run([start(), { type: 'PORT_SELECTED' }, { type: 'ERROR', kind: 'other', message: 'x' }])
  }
  const steps: FlasherAction[] = [
    start(mode),
    { type: 'PORT_SELECTED' },
    { type: 'CONNECTED' },
    { type: 'DETECTED', chip: 'ESP32', mac: 'aa:bb', flashSizeMb: 4 },
    { type: 'CONFIRM' },
    { type: 'CONFIRM_ACCEPTED' },
    { type: 'DOWNLOADED' },
    { type: 'VERIFIED' },
    { type: 'ERASED' },
    { type: 'WRITTEN' },
    { type: 'RESET_DONE' },
    { type: 'OPEN_MONITOR' },
  ]
  let s = initialFlasherState()
  for (const step of steps) {
    if (s.status === status) break
    s = flasherReducer(s, step)
  }
  if (s.status !== status) throw new Error(`stateIn: could not reach ${status} (at ${s.status})`)
  return s
}

describe('flasher state machine: happy paths', () => {
  it('fresh install walks idle -> ... -> done including erasing', () => {
    const states: FlasherStatus[] = []
    const actions: FlasherAction[] = [
      start('fresh'),
      { type: 'PORT_SELECTED' },
      { type: 'CONNECTED' },
      { type: 'DETECTED', chip: 'ESP32', mac: 'aa', flashSizeMb: 4 },
      { type: 'CONFIRM' },
      { type: 'CONFIRM_ACCEPTED' },
      { type: 'DOWNLOADED' },
      { type: 'VERIFIED' },
      { type: 'ERASED' },
      { type: 'WRITE_PROGRESS', progress: 50 },
      { type: 'WRITTEN' },
      { type: 'RESET_DONE' },
      { type: 'OPEN_MONITOR' },
    ]
    let s = initialFlasherState()
    for (const a of actions) {
      s = flasherReducer(s, a)
      states.push(s.status)
    }
    expect(states).toEqual([
      'selectingPort',
      'connecting',
      'detecting',
      'ready',
      'confirm',
      'downloading',
      'verifying',
      'erasing',
      'writing',
      'writing',
      'resetting',
      'done',
      'monitoring',
    ])
    expect(s.ctx.chip).toBe('ESP32')
    expect(s.ctx.mac).toBe('aa')
  })

  it('update install skips erasing: verifying goes straight to writing', () => {
    const s = run([
      start('update'),
      { type: 'PORT_SELECTED' },
      { type: 'CONNECTED' },
      { type: 'DETECTED', chip: 'ESP32', mac: 'aa', flashSizeMb: 4 },
      { type: 'CONFIRM' },
      { type: 'CONFIRM_ACCEPTED' },
      { type: 'DOWNLOADED' },
      { type: 'VERIFIED' },
    ])
    expect(s.status).toBe('writing')
    expect(s.ctx.mode).toBe('update')
  })
})

describe('flasher state machine: every transition', () => {
  it('idle + START -> selectingPort, storing the selection', () => {
    const s = flasherReducer(initialFlasherState(), start('update'))
    expect(s.status).toBe('selectingPort')
    expect(s.ctx).toMatchObject({
      variant: 'receiver',
      version: '2026.12.0',
      mode: 'update',
      progress: 0,
    })
  })

  it('START is ignored outside idle', () => {
    const s = stateIn('ready')
    expect(flasherReducer(s, start())).toBe(s)
  })

  it('selectingPort + PORT_SELECTED -> connecting', () => {
    expect(flasherReducer(stateIn('selectingPort'), { type: 'PORT_SELECTED' }).status).toBe(
      'connecting',
    )
  })

  it('selectingPort + PORT_CANCELLED -> idle without an error (user closed the picker)', () => {
    const s = flasherReducer(stateIn('selectingPort'), { type: 'PORT_CANCELLED' })
    expect(s.status).toBe('idle')
    expect(s.error).toBeNull()
  })

  it('connecting + CONNECTED -> detecting', () => {
    expect(flasherReducer(stateIn('connecting'), { type: 'CONNECTED' }).status).toBe('detecting')
  })

  it('detecting + DETECTED (ESP32) -> ready with chip info', () => {
    const s = flasherReducer(stateIn('detecting'), {
      type: 'DETECTED',
      chip: 'ESP32',
      mac: 'aa:bb',
      flashSizeMb: 8,
    })
    expect(s.status).toBe('ready')
    expect(s.ctx).toMatchObject({ chip: 'ESP32', mac: 'aa:bb', flashSizeMb: 8, warnings: [] })
  })

  it('detecting + DETECTED with flash under 4 MB -> ready with a warning', () => {
    const s = flasherReducer(stateIn('detecting'), {
      type: 'DETECTED',
      chip: 'ESP32',
      mac: 'aa',
      flashSizeMb: 2,
    })
    expect(s.status).toBe('ready')
    expect(s.ctx.warnings).toHaveLength(1)
    expect(s.ctx.warnings[0]).toMatch(/2 MB/)
  })

  it('detecting + DETECTED with unknown flash size does not warn', () => {
    const s = flasherReducer(stateIn('detecting'), {
      type: 'DETECTED',
      chip: 'ESP32',
      mac: 'aa',
      flashSizeMb: null,
    })
    expect(s.ctx.warnings).toEqual([])
  })

  it('detecting + DETECTED (ESP32-S3) -> error unsupportedChip, blocked', () => {
    const s = flasherReducer(stateIn('detecting'), {
      type: 'DETECTED',
      chip: 'ESP32-S3',
      mac: 'aa',
      flashSizeMb: 8,
    })
    expect(s.status).toBe('error')
    expect(s.error?.kind).toBe('unsupportedChip')
    expect(s.error?.from).toBe('detecting')
    expect(s.error?.message).toMatch(/ESP32-WROOM/)
  })

  it('ready + CONFIRM -> confirm', () => {
    expect(flasherReducer(stateIn('ready'), { type: 'CONFIRM' }).status).toBe('confirm')
  })

  it('confirm + CONFIRM_CANCELLED -> ready', () => {
    expect(flasherReducer(stateIn('confirm'), { type: 'CONFIRM_CANCELLED' }).status).toBe('ready')
  })

  it('confirm + CONFIRM_ACCEPTED -> downloading', () => {
    expect(flasherReducer(stateIn('confirm'), { type: 'CONFIRM_ACCEPTED' }).status).toBe(
      'downloading',
    )
  })

  it('downloading + DOWNLOADED -> verifying', () => {
    expect(flasherReducer(stateIn('downloading'), { type: 'DOWNLOADED' }).status).toBe('verifying')
  })

  it('verifying + VERIFIED -> erasing in fresh mode', () => {
    expect(flasherReducer(stateIn('verifying', 'fresh'), { type: 'VERIFIED' }).status).toBe(
      'erasing',
    )
  })

  it('verifying + VERIFIED -> writing in update mode', () => {
    expect(flasherReducer(stateIn('verifying', 'update'), { type: 'VERIFIED' }).status).toBe(
      'writing',
    )
  })

  it('erasing + ERASED -> writing', () => {
    expect(flasherReducer(stateIn('erasing'), { type: 'ERASED' }).status).toBe('writing')
  })

  it('writing + WRITE_PROGRESS updates progress and clamps to 0..100', () => {
    const w = stateIn('writing', 'update')
    expect(flasherReducer(w, { type: 'WRITE_PROGRESS', progress: 42 }).ctx.progress).toBe(42)
    expect(flasherReducer(w, { type: 'WRITE_PROGRESS', progress: 250 }).ctx.progress).toBe(100)
    expect(flasherReducer(w, { type: 'WRITE_PROGRESS', progress: -5 }).ctx.progress).toBe(0)
    expect(flasherReducer(w, { type: 'WRITE_PROGRESS', progress: NaN }).ctx.progress).toBe(0)
  })

  it('writing + WRITTEN -> resetting at 100%', () => {
    const s = flasherReducer(stateIn('writing', 'update'), { type: 'WRITTEN' })
    expect(s.status).toBe('resetting')
    expect(s.ctx.progress).toBe(100)
  })

  it('resetting + RESET_DONE -> done', () => {
    expect(flasherReducer(stateIn('resetting'), { type: 'RESET_DONE' }).status).toBe('done')
  })

  it('done + OPEN_MONITOR -> monitoring', () => {
    expect(flasherReducer(stateIn('done'), { type: 'OPEN_MONITOR' }).status).toBe('monitoring')
  })

  it('DISMISS from error -> idle, and the next START works', () => {
    const err = flasherReducer(stateIn('writing'), {
      type: 'ERROR',
      kind: 'disconnected',
      message: 'gone',
    })
    const idle = flasherReducer(err, { type: 'DISMISS' })
    expect(idle.status).toBe('idle')
    expect(idle.error).toBeNull()
    expect(flasherReducer(idle, start()).status).toBe('selectingPort')
  })
})

describe('flasher state machine: cancel and disconnect', () => {
  it('CANCEL in confirm -> ready', () => {
    expect(flasherReducer(stateIn('confirm'), { type: 'CANCEL' }).status).toBe('ready')
  })

  it.each(['selectingPort', 'connecting', 'detecting'] as const)(
    'CANCEL in %s -> idle',
    (status) => {
      expect(flasherReducer(stateIn(status), { type: 'CANCEL' }).status).toBe('idle')
    },
  )

  it('CANCEL is ignored once writing has started (no half-written cancel)', () => {
    const w = stateIn('writing', 'update')
    expect(flasherReducer(w, { type: 'CANCEL' })).toBe(w)
  })

  it.each(['ready', 'done', 'monitoring'] as const)('DISCONNECT in %s -> idle', (status) => {
    expect(flasherReducer(stateIn(status), { type: 'DISCONNECT' }).status).toBe('idle')
  })

  it('DISCONNECT is ignored while writing', () => {
    const w = stateIn('writing', 'update')
    expect(flasherReducer(w, { type: 'DISCONNECT' })).toBe(w)
  })
})

describe('flasher state machine: error paths', () => {
  const working: FlasherStatus[] = [
    'selectingPort',
    'connecting',
    'detecting',
    'ready',
    'confirm',
    'downloading',
    'verifying',
    'erasing',
    'writing',
    'resetting',
    'done',
    'monitoring',
  ]

  it.each(working)('ERROR from %s -> error, remembering where it came from', (status) => {
    const s = flasherReducer(stateIn(status, 'fresh'), {
      type: 'ERROR',
      kind: 'portBusy',
      message: 'busy',
      detail: 'raw',
    })
    expect(s.status).toBe('error')
    expect(s.error).toEqual({ kind: 'portBusy', message: 'busy', detail: 'raw', from: status })
  })

  it('hash mismatch during verifying becomes an error that can be dismissed', () => {
    const s = flasherReducer(stateIn('verifying'), {
      type: 'ERROR',
      kind: 'hashMismatch',
      message: 'bad sha',
    })
    expect(s.status).toBe('error')
    expect(s.error?.from).toBe('verifying')
    expect(flasherReducer(s, { type: 'DISMISS' }).status).toBe('idle')
  })

  it('device disconnected mid-write goes to error and recovers to idle', () => {
    const s = flasherReducer(stateIn('writing', 'update'), {
      type: 'ERROR',
      kind: 'disconnected',
      message: 'lost',
    })
    expect(s.error?.kind).toBe('disconnected')
    expect(s.error?.from).toBe('writing')
    expect(flasherReducer(s, { type: 'DISMISS' }).status).toBe('idle')
  })

  it('ERROR from idle is ignored', () => {
    const s = initialFlasherState()
    expect(flasherReducer(s, { type: 'ERROR', kind: 'other', message: 'x' })).toBe(s)
  })

  it('ERROR from error is ignored (keeps the first error)', () => {
    const first = flasherReducer(stateIn('connecting'), {
      type: 'ERROR',
      kind: 'portBusy',
      message: 'a',
    })
    expect(flasherReducer(first, { type: 'ERROR', kind: 'other', message: 'b' })).toBe(first)
  })

  it('DISMISS is ignored outside error', () => {
    const s = stateIn('ready')
    expect(flasherReducer(s, { type: 'DISMISS' })).toBe(s)
  })
})

describe('flasher state machine: out-of-order actions are ignored', () => {
  it('DOWNLOADED while ready does nothing', () => {
    const s = stateIn('ready')
    expect(flasherReducer(s, { type: 'DOWNLOADED' })).toBe(s)
  })

  it('WRITTEN while erasing does nothing', () => {
    const s = stateIn('erasing')
    expect(flasherReducer(s, { type: 'WRITTEN' })).toBe(s)
  })
})
