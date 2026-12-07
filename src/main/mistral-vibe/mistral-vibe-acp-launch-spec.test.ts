import { describe, expect, it } from 'vitest'
import { MISTRAL_VIBE_ACP_DIALECT } from '../acp/acp-dialects/mistral-vibe-dialect'
import { AcpAgentError } from '../acp/transport/acp-errors'

describe('MISTRAL_VIBE_ACP_DIALECT', () => {
  it('maps Vibe -31001 usage-limit and plain rate-limit errors', () => {
    const at = Date.parse('2026-12-07T12:00:00Z')
    const resetAt = '2026-12-07T14:00:00Z'

    expect(
      MISTRAL_VIBE_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-31001, "You're out of Vibe allowance.", {
          reason: 'usage_limit',
          resetAt
        }),
        at
      )
    ).toEqual({
      stopReason: 'rate_limit',
      usageLimit: { resetsAt: Date.parse(resetAt) }
    })

    expect(
      MISTRAL_VIBE_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-31001, 'Rate limit exceeded for mistral (model: mistral-large).', {
          provider: 'mistral',
          model: 'mistral-large'
        }),
        at
      )
    ).toEqual({ stopReason: 'rate_limit' })

    expect(
      MISTRAL_VIBE_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-31001, "You're out of Vibe allowance.", {
          reason: 'usage_limit',
          resetAt: 'not-a-date'
        }),
        at
      )
    ).toEqual({ stopReason: 'rate_limit' })

    expect(
      MISTRAL_VIBE_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-32603, 'Internal error', { reason: 'other' }),
        at
      )
    ).toBeUndefined()
  })

  it('normalizes write_file null oldText from rawOutput.file_existed and previous_content', () => {
    const overwrite = MISTRAL_VIBE_ACP_DIALECT.normalizeToolUpdate?.({
      toolCallId: 'tc-1',
      status: 'completed',
      content: [{ type: 'diff', path: 'a.ts', oldText: null, newText: 'new\n' }],
      rawOutput: { file_existed: true, previous_content: 'old\n' }
    })
    expect(overwrite?.content).toEqual([
      { type: 'diff', path: 'a.ts', oldText: 'old\n', newText: 'new\n' }
    ])

    const unreadableOverwrite = MISTRAL_VIBE_ACP_DIALECT.normalizeToolUpdate?.({
      toolCallId: 'tc-2',
      status: 'completed',
      content: [{ type: 'diff', path: 'bin.dat', oldText: null, newText: 'bytes' }],
      rawOutput: { file_existed: true, previous_content: null }
    })
    expect(unreadableOverwrite?.content).toEqual([
      { type: 'diff', path: 'bin.dat', oldText: '', newText: 'bytes' }
    ])

    const create = MISTRAL_VIBE_ACP_DIALECT.normalizeToolUpdate?.({
      toolCallId: 'tc-3',
      status: 'completed',
      content: [{ type: 'diff', path: 'fresh.ts', oldText: null, newText: 'hello\n' }],
      rawOutput: { file_existed: false, previous_content: null }
    })
    expect(create?.content).toEqual([
      { type: 'diff', path: 'fresh.ts', oldText: null, newText: 'hello\n' }
    ])

    const running = MISTRAL_VIBE_ACP_DIALECT.normalizeToolUpdate?.({
      toolCallId: 'tc-4',
      status: 'in_progress',
      content: [{ type: 'diff', path: 'pending.ts', oldText: null, newText: 'draft\n' }]
    })
    expect(running?.content).toEqual([
      { type: 'diff', path: 'pending.ts', oldText: '', newText: 'draft\n' }
    ])
  })
})
