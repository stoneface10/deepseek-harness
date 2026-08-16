import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { ChildProcess } from 'node:child_process'
import { spawnSubprocess } from '../src/spawn.ts'
import type { SpawnInternals } from '../src/spawn.ts'

function fakeChild(): ChildProcess {
  return Object.assign(new EventEmitter(), {
    pid: undefined,
    stdin: null,
    stdout: null,
    stderr: null,
    exitCode: 0,
    signalCode: null,
    kill: vi.fn(() => true),
  }) as unknown as ChildProcess
}

describe('spawnSubprocess platform options', () => {
  it.each([
    ['win32', true, false],
    ['linux', false, true],
  ] as const)('sets hidden-window and detached options for %s', async (platform, windowsHide, detached) => {
    const child = fakeChild()
    const spawn = vi.fn(() => {
      queueMicrotask(() => { child.emit('close', 0, null) })
      return child
    })
    const handle = spawnSubprocess({
      argv: ['probe', '--ok'],
      cwd: process.cwd(),
      stdio: { stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' },
      graceMs: 1_000,
    }, {
      platform,
      spillDir: process.cwd(),
      spawn: spawn as unknown as NonNullable<SpawnInternals['spawn']>,
    })
    await handle.done

    expect(spawn).toHaveBeenCalledWith('probe', ['--ok'], expect.objectContaining({
      windowsHide,
      detached,
    }))
  })
})
