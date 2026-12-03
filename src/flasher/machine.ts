// Pure reducer for the flasher state machine (CLAUDE.md spec 9.3).
//
//   idle -> selectingPort -> connecting -> detecting -> ready
//        -> confirm -> downloading -> verifying -> erasing (fresh only)
//        -> writing -> resetting -> done -> monitoring
// Any state can go to error; error goes back to idle via DISMISS.
// No side effects here: the caller runs the hardware work and dispatches results.

import type { FlashMode, Variant } from './manifest'

export type FlasherStatus =
  | 'idle'
  | 'selectingPort'
  | 'connecting'
  | 'detecting'
  | 'ready'
  | 'confirm'
  | 'downloading'
  | 'verifying'
  | 'erasing'
  | 'writing'
  | 'resetting'
  | 'done'
  | 'monitoring'
  | 'error'

export type ErrorKind =
  | 'portBusy'
  | 'permissionDenied'
  | 'disconnected'
  | 'bootloaderTimeout'
  | 'unsupportedChip'
  | 'hashMismatch'
  | 'downloadFailed'
  | 'nvsOverlap'
  | 'other'

export interface FlasherContext {
  variant: Variant | null
  version: string | null
  mode: FlashMode | null
  chip: string | null
  mac: string | null
  flashSizeMb: number | null
  warnings: string[]
  /** Overall write progress, 0 to 100. */
  progress: number
}

export interface FlasherError {
  kind: ErrorKind
  message: string
  /** Raw error text and esptool log, shown under "Technical details". */
  detail?: string
  /** State the error interrupted, so the UI can offer the right recovery. */
  from: FlasherStatus
}

export interface FlasherState {
  status: FlasherStatus
  ctx: FlasherContext
  error: FlasherError | null
}

export type FlasherAction =
  | { type: 'START'; variant: Variant; version: string; mode: FlashMode }
  | { type: 'PORT_SELECTED' }
  | { type: 'PORT_CANCELLED' }
  | { type: 'CONNECTED' }
  | { type: 'DETECTED'; chip: string; mac: string; flashSizeMb: number | null }
  | { type: 'CONFIRM' }
  | { type: 'CONFIRM_ACCEPTED' }
  | { type: 'CONFIRM_CANCELLED' }
  | { type: 'CANCEL' }
  | { type: 'DISCONNECT' }
  | { type: 'DOWNLOADED' }
  | { type: 'VERIFIED' }
  | { type: 'ERASED' }
  | { type: 'WRITE_PROGRESS'; progress: number }
  | { type: 'WRITTEN' }
  | { type: 'RESET_DONE' }
  | { type: 'OPEN_MONITOR' }
  | { type: 'ERROR'; kind: ErrorKind; message: string; detail?: string }
  | { type: 'DISMISS' }

export function initialFlasherState(): FlasherState {
  return {
    status: 'idle',
    ctx: {
      variant: null,
      version: null,
      mode: null,
      chip: null,
      mac: null,
      flashSizeMb: null,
      warnings: [],
      progress: 0,
    },
    error: null,
  }
}

/** Classic ESP32 is the only chip Zat supports. */
export const SUPPORTED_CHIP = 'ESP32'
/** Flash smaller than this produces a warning in the UI. */
export const MIN_FLASH_MB = 4

function toError(
  state: FlasherState,
  action: Extract<FlasherAction, { type: 'ERROR' }>,
): FlasherState {
  return {
    status: 'error',
    ctx: state.ctx,
    error: {
      kind: action.kind,
      message: action.message,
      detail: action.detail,
      from: state.status,
    },
  }
}

function go(
  state: FlasherState,
  status: FlasherStatus,
  ctx?: Partial<FlasherContext>,
): FlasherState {
  return { status, ctx: ctx ? { ...state.ctx, ...ctx } : state.ctx, error: null }
}

/** Pure transition function. Invalid actions for the current state return the state unchanged. */
export function flasherReducer(state: FlasherState, action: FlasherAction): FlasherState {
  const s = state.status

  // Errors can interrupt any working state.
  if (action.type === 'ERROR') {
    if (s === 'idle' || s === 'error') return state
    return toError(state, action)
  }

  switch (action.type) {
    case 'START':
      if (s !== 'idle') return state
      return go(state, 'selectingPort', {
        variant: action.variant,
        version: action.version,
        mode: action.mode,
        chip: null,
        mac: null,
        flashSizeMb: null,
        warnings: [],
        progress: 0,
      })

    case 'PORT_SELECTED':
      return s === 'selectingPort' ? go(state, 'connecting') : state

    case 'PORT_CANCELLED':
      return s === 'selectingPort' ? go(state, 'idle') : state

    case 'CONNECTED':
      return s === 'connecting' ? go(state, 'detecting') : state

    case 'DETECTED': {
      if (s !== 'detecting') return state
      if (action.chip !== SUPPORTED_CHIP) {
        return toError(state, {
          type: 'ERROR',
          kind: 'unsupportedChip',
          message: `${action.chip} is not supported. Zat targets the ESP32-WROOM DevKit.`,
        })
      }
      const warnings =
        action.flashSizeMb !== null && action.flashSizeMb < MIN_FLASH_MB
          ? [
              `Flash is ${String(action.flashSizeMb)} MB; Zat expects at least ${String(MIN_FLASH_MB)} MB.`,
            ]
          : []
      return go(state, 'ready', {
        chip: action.chip,
        mac: action.mac,
        flashSizeMb: action.flashSizeMb,
        warnings,
      })
    }

    case 'CONFIRM':
      return s === 'ready' ? go(state, 'confirm') : state

    case 'CONFIRM_ACCEPTED':
      return s === 'confirm' ? go(state, 'downloading') : state

    case 'CONFIRM_CANCELLED':
      return s === 'confirm' ? go(state, 'ready') : state

    case 'CANCEL':
      // Confirm returns to ready; the other pre-flash steps close the port and go idle.
      if (s === 'confirm') return go(state, 'ready')
      if (s === 'selectingPort' || s === 'connecting' || s === 'detecting') return go(state, 'idle')
      return state

    case 'DISCONNECT':
      return s === 'ready' || s === 'done' || s === 'monitoring' ? go(state, 'idle') : state

    case 'DOWNLOADED':
      return s === 'downloading' ? go(state, 'verifying') : state

    case 'VERIFIED':
      if (s !== 'verifying') return state
      return go(state, state.ctx.mode === 'fresh' ? 'erasing' : 'writing')

    case 'ERASED':
      return s === 'erasing' ? go(state, 'writing') : state

    case 'WRITE_PROGRESS':
      return s === 'writing'
        ? go(state, 'writing', { progress: clampPercent(action.progress) })
        : state

    case 'WRITTEN':
      return s === 'writing' ? go(state, 'resetting', { progress: 100 }) : state

    case 'RESET_DONE':
      return s === 'resetting' ? go(state, 'done') : state

    case 'OPEN_MONITOR':
      return s === 'done' ? go(state, 'monitoring') : state

    case 'DISMISS':
      return s === 'error' ? go(state, 'idle') : state

    default:
      return state
  }
}

function clampPercent(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, n))
}
