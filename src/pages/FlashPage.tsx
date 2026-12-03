import { AlertTriangle, Usb } from 'lucide-react'
import { Suspense, useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '../components/ui/button'
import { BuildFromSource } from '../lib/docs'
import { cn } from '../lib/utils'
import { useDocumentTitle } from '../lib/use-document-title'
import { classifyError, createEspFlasher, type EspFlasher, type WritePart } from '../flasher/esp'
import { type FlashMode, type Variant, type ZatManifest } from '../flasher/manifest'
import { flasherReducer, initialFlasherState, type ErrorKind } from '../flasher/machine'
import { SERIAL_FILTERS } from '../flasher/usbIds'
import {
  DownloadError,
  downloadParts,
  loadIndex,
  loadManifest,
  planFlash,
  type FirmwareIndex,
} from '../flasher/run'

const BOARDS: { variant: Variant; label: string; purpose: string; where: string }[] = [
  {
    variant: 'receiver',
    label: 'Receiver',
    purpose: 'Receives LoRa packets and publishes them to MQTT.',
    where: 'Place it within Wi-Fi range of your network.',
  },
  {
    variant: 'transmitter',
    label: 'Transmitter',
    purpose: 'Reads the P1 port on the meter and sends readings over LoRa.',
    where: 'Install at the meter, powered from the P1 port.',
  },
  {
    variant: 'transmitter-test',
    label: 'Transmitter, test mode',
    purpose: 'Sends mock readings. Ignores the P1 port.',
    where: 'Bench testing only.',
  },
]

const VARIANT_SET = new Set<string>(BOARDS.map((b) => b.variant))

export function FlashPage() {
  useDocumentTitle('Flash · Zat')
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<'flash' | 'source'>('flash')
  const supported = typeof navigator !== 'undefined' && 'serial' in navigator

  const [index, setIndex] = useState<FirmwareIndex | null>(null)
  const [variant, setVariant] = useState<Variant>(() => {
    const v = params.get('variant')
    return v && VARIANT_SET.has(v) ? (v as Variant) : 'receiver'
  })
  const [version, setVersion] = useState<string | null>(params.get('v'))
  const [mode, setMode] = useState<FlashMode>('fresh')
  // Manifest state is keyed by version and board, so a stale response can never show under a new selection.
  const [manifestState, setManifestState] = useState<{
    key: string
    manifest?: ZatManifest
    error?: string
  }>({ key: '' })
  const manifestKey = `${version ?? ''}/${variant}`
  const manifest = manifestState.key === manifestKey ? (manifestState.manifest ?? null) : null
  const manifestError = manifestState.key === manifestKey ? (manifestState.error ?? null) : null
  const [state, dispatch] = useReducer(flasherReducer, undefined, initialFlasherState)
  const [log, setLog] = useState<string[]>([])

  const espRef = useRef<EspFlasher | null>(null)
  const portRef = useRef<SerialPort | null>(null)

  useEffect(() => {
    let alive = true
    loadIndex()
      .then((idx) => {
        if (!alive) return
        setIndex(idx)
        setVersion((current) => current ?? idx.latest)
      })
      .catch(() => {
        if (alive) setIndex({ latest: null, versions: [] })
      })
    return () => {
      alive = false
    }
  }, [])

  // Keep the URL in step with the selection so the page can be shared and deep-linked.
  useEffect(() => {
    const next = new URLSearchParams(params)
    if (version) next.set('v', version)
    next.set('variant', variant)
    if (next.toString() !== params.toString()) setParams(next, { replace: true })
    // params is intentionally omitted: we only write the selection, never read it back.
  }, [version, variant, setParams]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!version) return
    let alive = true
    const key = `${version}/${variant}`
    loadManifest(version, variant)
      .then((m) => {
        if (alive) setManifestState({ key, manifest: m })
      })
      .catch((err: unknown) => {
        if (alive)
          setManifestState({
            key,
            error: err instanceof Error ? err.message : 'manifest unavailable',
          })
      })
    return () => {
      alive = false
    }
  }, [version, variant])

  const appendLog = useCallback((line: string) => {
    setLog((prev) => [...prev.slice(-199), line])
  }, [])

  const closePort = useCallback(async () => {
    const esp = espRef.current
    espRef.current = null
    if (esp) {
      await esp.close()
    } else if (portRef.current) {
      await portRef.current.close().catch(() => undefined)
    }
    portRef.current = null
  }, [])

  const fail = useCallback(
    (err: unknown) => {
      const classified = classifyError(err)
      const kind: ErrorKind = err instanceof DownloadError ? err.kind : classified.kind
      const message = err instanceof DownloadError ? err.message : classified.message
      dispatch({ type: 'ERROR', kind, message, detail: classified.detail })
      void closePort()
    },
    [closePort],
  )

  const connect = async () => {
    if (!version) return
    dispatch({ type: 'START', variant, version, mode })
    let port: SerialPort
    try {
      port = await navigator.serial.requestPort({ filters: [...SERIAL_FILTERS] })
    } catch (err) {
      // The user closing the picker is a normal action, not an error.
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        dispatch({ type: 'PORT_CANCELLED' })
        return
      }
      fail(err)
      return
    }
    portRef.current = port
    dispatch({ type: 'PORT_SELECTED' })
    const esp = createEspFlasher({ onLog: appendLog })
    espRef.current = esp
    try {
      await esp.connect(port)
      dispatch({ type: 'CONNECTED' })
      const info = await esp.detect()
      dispatch({ type: 'DETECTED', chip: info.chip, mac: info.mac, flashSizeMb: info.flashSizeMb })
    } catch (err) {
      fail(err)
    }
  }

  const runFlash = async () => {
    const esp = espRef.current
    if (!esp || !version) return
    dispatch({ type: 'CONFIRM_ACCEPTED' })
    try {
      const fresh = await loadManifest(version, variant)
      const plan = planFlash(fresh, mode)
      const data: WritePart[] = await downloadParts(version, variant, plan)
      dispatch({ type: 'DOWNLOADED' })
      dispatch({ type: 'VERIFIED' })
      if (mode === 'fresh') {
        await esp.eraseFlash()
        dispatch({ type: 'ERASED' })
      }
      await esp.writeFlash(data, (p) => {
        const index = data.findIndex((d) => d.path === p.path)
        const overall = ((index + p.percent / 100) / data.length) * 100
        dispatch({ type: 'WRITE_PROGRESS', progress: overall })
      })
      dispatch({ type: 'WRITTEN' })
      await esp.hardReset()
      dispatch({ type: 'RESET_DONE' })
      await closePort()
    } catch (err) {
      fail(err)
    }
  }

  const { status, ctx, error } = state
  const busy = [
    'selectingPort',
    'connecting',
    'detecting',
    'downloading',
    'verifying',
    'erasing',
    'writing',
    'resetting',
  ].includes(status)
  const hasVersions = (index?.versions.length ?? 0) > 0
  const selectedBoard = BOARDS.find((b) => b.variant === variant)

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Flash firmware</h1>
        <p className="text-muted-foreground">
          Flash a Zat board straight from this browser, or build the firmware yourself.
        </p>
      </header>

      <div role="tablist" aria-label="Flash options" className="border-border flex gap-2 border-b">
        {(['flash', 'source'] as const).map((id) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id)
            }}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm',
              tab === id
                ? 'border-primary font-medium'
                : 'text-muted-foreground border-transparent',
            )}
          >
            {id === 'flash' ? 'Flash' : 'Build from source'}
          </button>
        ))}
      </div>

      {tab === 'source' && (
        <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
          <BuildFromSource />
        </Suspense>
      )}

      {tab === 'flash' && !supported && (
        <div className="border-border bg-card rounded-2xl border p-5 text-sm">
          <p className="font-medium">This browser cannot flash boards.</p>
          <p className="text-muted-foreground mt-1">
            Flashing uses Web Serial, which works only in Chrome, Edge and Opera on a desktop with a
            USB cable. Firefox and Safari cannot flash. Use the build instructions instead.
          </p>
        </div>
      )}

      {tab === 'flash' && supported && index && !hasVersions && (
        <div className="border-border rounded-2xl border border-dashed p-6 text-sm">
          <p className="font-medium">No firmware has been published yet.</p>
          <p className="text-muted-foreground mt-1">
            Build the firmware yourself in the Arduino IDE, following{' '}
            <Link className="underline" to="/build-from-source">
              build from source
            </Link>
            .
          </p>
        </div>
      )}

      {tab === 'flash' && supported && hasVersions && (
        <>
          <fieldset
            className="flex flex-col gap-3"
            disabled={busy || status === 'ready' || status === 'confirm' || status === 'done'}
          >
            <legend className="mb-2 text-sm font-medium">1. Board</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {BOARDS.map((board) => (
                <label
                  key={board.variant}
                  className={cn(
                    'has-[:focus-visible]:outline-ring flex cursor-pointer flex-col gap-1 rounded-2xl border p-4 text-sm shadow-sm transition-colors has-[:focus-visible]:outline-2',
                    variant === board.variant
                      ? 'border-primary bg-primary/5'
                      : 'border-border bg-card',
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <input
                      type="radio"
                      name="board"
                      value={board.variant}
                      checked={variant === board.variant}
                      onChange={() => {
                        setVariant(board.variant)
                      }}
                    />
                    {board.label}
                  </span>
                  <span className="text-muted-foreground">{board.purpose}</span>
                  <span className="text-muted-foreground text-xs">{board.where}</span>
                </label>
              ))}
            </div>
            {variant === 'transmitter-test' && (
              <p
                role="note"
                className="flex gap-2 rounded-2xl border border-amber-500/50 bg-amber-500/5 p-3 text-sm"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                Bench testing only. Mock readings, ignores the P1 port. Flash the normal transmitter
                before installing at the meter.
              </p>
            )}
          </fieldset>

          <div className="flex flex-col gap-3 text-sm">
            <label className="flex flex-col gap-1">
              <span className="font-medium">2. Version</span>
              <select
                value={version ?? ''}
                disabled={busy}
                onChange={(e) => {
                  setVersion(e.target.value)
                }}
                className="border-border bg-card h-10 rounded-xl border px-3"
              >
                {index?.versions.map((v) => (
                  <option key={v.version} value={v.version}>
                    {v.version}
                    {v.prerelease ? ' (pre-release)' : ''}
                    {v.version === index.latest ? ' (latest)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {manifestError && (
              <p className="text-red-600 dark:text-red-400">
                Could not read this release: {manifestError}
              </p>
            )}
            {manifest && (
              <div className="border-border bg-card rounded-2xl border p-4">
                <p className="font-medium">Pairing defaults in this build</p>
                <p className="text-muted-foreground mt-1">
                  Network ID {manifest.zat.defaults.networkId}, channel{' '}
                  {manifest.zat.defaults.channel} (
                  {(850.15 + Number.parseInt(manifest.zat.defaults.channel, 16)).toFixed(2)} MHz),
                  level {manifest.zat.defaults.level}, power {manifest.zat.defaults.powerDbm} dBm.
                  Both boards must use the same network ID, channel and level. Check that the
                  frequency is allowed where you live. To change them, build from source.
                </p>
              </div>
            )}
          </div>

          <fieldset className="flex flex-col gap-3" disabled={busy || status !== 'idle'}>
            <legend className="mb-2 text-sm font-medium">3. Install mode</legend>
            {(
              [
                [
                  'fresh',
                  'Fresh install (erase)',
                  'Erases the whole flash, then writes the full image. Wi-Fi, MQTT, OTA and admin settings are lost. Use it for new boards or to factory-reset.',
                ],
                [
                  'update',
                  'Update (keep settings)',
                  'Writes the new firmware and keeps saved settings. Use it on a board that already runs Zat.',
                ],
              ] as const
            ).map(([value, label, text]) => (
              <label
                key={value}
                className="border-border bg-card flex items-start gap-3 rounded-2xl border p-4 text-sm"
              >
                <input
                  type="radio"
                  name="mode"
                  className="mt-1"
                  value={value}
                  checked={mode === value}
                  onChange={() => {
                    setMode(value)
                  }}
                />
                <span className="flex flex-col gap-1">
                  <span className="font-medium">{label}</span>
                  <span className="text-muted-foreground">{text}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="flex flex-col gap-4">
            <p className="text-sm font-medium">4. Flash</p>
            {status === 'idle' && (
              <Button
                onClick={() => {
                  void connect()
                }}
                disabled={!version || !selectedBoard}
              >
                <Usb className="h-4 w-4" aria-hidden="true" />
                Connect {selectedBoard?.label.toLowerCase() ?? 'board'}
              </Button>
            )}
            {status === 'ready' && ctx.chip && (
              <div className="border-border bg-card rounded-2xl border p-4 text-sm">
                <p className="font-medium">Connected: {ctx.chip}</p>
                <p className="text-muted-foreground">
                  MAC {ctx.mac ?? '—'}, flash{' '}
                  {ctx.flashSizeMb === null ? 'unknown' : `${String(ctx.flashSizeMb)} MB`}
                </p>
                {ctx.warnings.map((w) => (
                  <p key={w} className="mt-2 text-amber-700 dark:text-amber-400">
                    {w}
                  </p>
                ))}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    onClick={() => {
                      dispatch({ type: 'CONFIRM' })
                    }}
                    disabled={!manifest}
                  >
                    Continue
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      dispatch({ type: 'DISCONNECT' })
                      void closePort()
                    }}
                  >
                    Disconnect
                  </Button>
                </div>
              </div>
            )}
            {status === 'confirm' && (
              <div
                role="alertdialog"
                aria-labelledby="confirm-title"
                className="border-border bg-card rounded-2xl border p-4 text-sm"
              >
                <p id="confirm-title" className="font-medium">
                  {mode === 'fresh'
                    ? 'Erase the flash and install this firmware? All saved settings on the board will be lost.'
                    : 'Install this firmware and keep saved settings?'}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    onClick={() => {
                      void runFlash()
                    }}
                  >
                    Flash now
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      dispatch({ type: 'CONFIRM_CANCELLED' })
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            {(busy || status === 'resetting') && (
              <div className="flex flex-col gap-2 text-sm">
                <p aria-live="polite">{statusText(status)}</p>
                {(status === 'writing' || status === 'resetting') && (
                  <div
                    role="progressbar"
                    aria-label="Write progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(ctx.progress)}
                    className="bg-muted h-2 w-full overflow-hidden rounded-full"
                  >
                    <div
                      className="bg-primary h-full transition-[width] duration-200"
                      style={{ width: `${String(ctx.progress)}%` }}
                    />
                  </div>
                )}
                {status === 'erasing' && (
                  <p className="text-muted-foreground">This takes about 10 to 20 seconds.</p>
                )}
              </div>
            )}
            {status === 'done' && (
              <div className="border-border bg-card rounded-2xl border p-4 text-sm">
                <p className="font-medium">Flashed and reset.</p>
                <p className="text-muted-foreground mt-1">
                  Next, follow{' '}
                  <Link className="underline" to="/setup">
                    setup
                  </Link>{' '}
                  to join the board to your network. A live serial monitor is not part of this build
                  yet.
                </p>
                <Button
                  className="mt-4"
                  variant="outline"
                  onClick={() => {
                    dispatch({ type: 'DISCONNECT' })
                  }}
                >
                  Flash another board
                </Button>
              </div>
            )}
            {status === 'error' && error && (
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-2xl border border-red-500/50 bg-red-500/5 p-4 text-sm"
              >
                <p className="font-medium">{error.message}</p>
                <details>
                  <summary className="text-muted-foreground cursor-pointer">
                    Technical details
                  </summary>
                  <pre className="mt-2 font-mono text-xs whitespace-pre-wrap">
                    {error.detail ?? 'none'}
                  </pre>
                </details>
                <Button
                  variant="outline"
                  className="self-start"
                  onClick={() => {
                    dispatch({ type: 'DISMISS' })
                  }}
                >
                  Start again
                </Button>
              </div>
            )}
          </div>

          <details className="border-border bg-card rounded-2xl border p-4 text-sm">
            <summary className="cursor-pointer">Flasher log ({log.length} lines)</summary>
            <pre
              className={cn('mt-3 max-h-64 overflow-auto font-mono text-xs whitespace-pre-wrap')}
              role="log"
              aria-live="off"
            >
              {log.join('\n') || 'No output yet.'}
            </pre>
          </details>

          <p className="text-muted-foreground text-sm">
            Connect over USB with a data cable. On Linux, add your user to the dialout group.
          </p>
        </>
      )}
    </section>
  )
}

function statusText(status: string): string {
  switch (status) {
    case 'selectingPort':
      return 'Choose the board in the browser dialog…'
    case 'connecting':
      return 'Connecting to the bootloader…'
    case 'detecting':
      return 'Reading chip details…'
    case 'downloading':
      return 'Downloading firmware…'
    case 'verifying':
      return 'Checking SHA-256…'
    case 'erasing':
      return 'Erasing flash…'
    case 'writing':
      return 'Writing firmware…'
    case 'resetting':
      return 'Resetting the board…'
    default:
      return ''
  }
}
