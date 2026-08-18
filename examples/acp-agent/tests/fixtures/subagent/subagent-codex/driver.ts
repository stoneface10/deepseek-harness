#!/usr/bin/env node
/** Inspect the public Codex provider composition without invoking the product. */

import { boot, resolveConfigPath } from '@deepseek-ai/dsh-app-boot'
import type {} from '@deepseek-ai/dsh-subagent'
import type {} from '@deepseek-ai/dsh-tools'

const configPath = process.argv[2]
if (configPath === undefined) {
  throw new Error('subagent-codex Loader composition driver requires a config path')
}

let starts = 0
const ctx = await boot(
  'subagent-codex-loader-composition',
  resolveConfigPath(configPath, undefined),
  undefined,
  (hostCtx) => {
    hostCtx.on('subagent/start', () => {
      starts += 1
    })
  },
)

try {
  const providerNames = ['codex-luna', 'codex-terra', 'codex-sol']
  const providerDescriptors = providerNames.map((name) => {
    const provider = ctx.subagents.getProvider(name)
    if (provider === undefined) throw new Error(`${name} provider was not registered`)
    return {
      name: provider.name,
      capabilities: provider.capabilities,
      inheritsParentContext: provider.inheritsParentContext,
    }
  })
  const toolNames = ['subagent_codex_luna', 'subagent_codex_terra', 'subagent_codex_sol']
  const tools = toolNames.map((name) => {
    const tool = ctx.tools.schemas().find(schema => schema.name === name)
    if (tool === undefined) throw new Error(`${name} tool was not registered`)
    const properties = tool.parameters.properties
    if (typeof properties !== 'object' || properties === null || Array.isArray(properties)) {
      throw new Error(`${name} tool has invalid parameter properties`)
    }
    return {
      name: tool.name,
      parameterNames: Object.keys(properties).sort(),
      required: tool.parameters.required,
    }
  })
  const jobTools = ctx.tools.schemas()
    .map(schema => schema.name)
    .filter(name => name === 'job_kill' || name === 'job_list' || name === 'job_output')
    .sort()

  process.stdout.write(`${JSON.stringify({
    providers: ctx.subagents.list(),
    providerDescriptors,
    tools,
    jobTools,
    starts,
  })}\n`)
} finally {
  await ctx.fiber.dispose()
}
