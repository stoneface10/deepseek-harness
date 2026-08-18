/**
 * Fixed Codex one-shot subagent provider. Every accepted run starts a fresh
 * official `codex app-server --stdio` process in the delegating Session's
 * workspace and publishes only after an ephemeral thread exists.
 *
 * @module @deepseek-ai/dsh-subagent-codex
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout'
import {
  assertPositiveFinite,
  NO_START_CAPABILITIES,
  resolveChildCwd,
  type ResolvedSubagentStartRequest,
  type SubagentCapabilities,
  type SubagentProvider,
} from '@deepseek-ai/dsh-subagent'
import {
  DEFAULT_DISPOSE_GRACE_MS,
  startCodexRun,
  type CodexReasoningEffort,
  type CodexRunSpec,
} from './run.ts'

export const name = 'subagent-codex'
export const inject = ['subagents', 'subprocess']

/** Deployment-owned provider identity, native Codex route, and process policy. */
export interface Config {
  /** Registry name exposed to delegation tools. */
  providerName?: string
  /** Optional Codex model slug; omission preserves the native CLI default. */
  model?: string
  /** Optional native Codex reasoning level. */
  reasoningEffort?: CodexReasoningEffort
  /**
   * Explicit environment entries layered over the subprocess seam's
   * credential-scrubbed parent environment.
   */
  env?: Record<string, string>
  /** Grace in milliseconds for app-server process-tree termination. */
  disposeGraceMs?: number
}

export const Config: z<Config> = z.object({
  providerName: z.string().min(1).default('codex'),
  model: z.string().min(1),
  reasoningEffort: z.union(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']),
  env: z.dict(z.string()).default({}),
  disposeGraceMs: z.number().default(DEFAULT_DISPOSE_GRACE_MS),
})

type ResolvedConfig = {
  readonly providerName: string
  readonly model?: string
  readonly reasoningEffort?: CodexReasoningEffort
  readonly env: Record<string, string>
  readonly disposeGraceMs: number
}

class CodexProvider implements SubagentProvider {
  readonly name: string
  readonly capabilities: SubagentCapabilities = NO_START_CAPABILITIES
  readonly inheritsParentContext = false

  constructor(
    private readonly ctx: Context,
    private readonly config: ResolvedConfig,
  ) {
    this.name = config.providerName
  }

  start(request: ResolvedSubagentStartRequest) {
    const parentCwd = request.parent.session.header.cwd
    if (parentCwd === undefined) {
      throw new Error(
        'subagent-codex: no working directory for the child — delegate from a parent session that has one',
      )
    }
    const spec: CodexRunSpec = {
      cwd: resolveChildCwd(
        'subagent-codex',
        undefined,
        parentCwd,
      ),
      env: this.config.env,
      disposeGraceMs: this.config.disposeGraceMs,
      ...this.config.model === undefined ? {} : { model: this.config.model },
      ...this.config.reasoningEffort === undefined
        ? {}
        : { reasoningEffort: this.config.reasoningEffort },
      spawn: spawnSpec => this.ctx.subprocess.spawn(spawnSpec),
      onError: (error, stopReason) => {
        this.ctx.logger.warn(
          `subagent-codex: child run failed (${stopReason}): ${error.message}`,
        )
      },
    }
    return startCodexRun(request, spec)
  }
}

const SAFE_CODEX_CONFIG_ATOM = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * Register one named Codex provider with optional native route overrides.
 * @param ctx - context carrying shared subagent and subprocess services.
 * @param config - provider identity, native route, environment, and disposal grace.
 */
export function apply(ctx: Context, config: Config): void {
  const resolved = config as ResolvedConfig
  if (resolved.model !== undefined && !SAFE_CODEX_CONFIG_ATOM.test(resolved.model)) {
    throw new Error('subagent-codex: model must be a shell-safe Codex model slug')
  }
  assertPositiveFinite(
    'subagent-codex',
    'disposeGraceMs',
    resolved.disposeGraceMs,
  )
  if (resolved.disposeGraceMs > MAX_TIMER_DELAY_MS) {
    throw new Error(
      `subagent-codex: disposeGraceMs must be no greater than ${MAX_TIMER_DELAY_MS}`,
    )
  }
  ctx.subagents.registerProvider(new CodexProvider(ctx, resolved))
}
