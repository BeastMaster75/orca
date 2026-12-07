import { z } from 'zod'
import { usageLimitResetsAt } from '../../../shared/agent-session/failures/agent-session-usage-limit'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import type { ToolCallUpdate } from '../generated/acp-protocol.generated'
import {
  ACP_FORM_ELICITATION_METHOD,
  acpFormElicitationPresentation
} from '../requests/acp-form-elicitation'
import { isAcpUrlElicitation } from '../requests/acp-url-elicitation'
import type { AcpAgentError } from '../transport/acp-errors'
import type { AcpDialect, AcpTurnEnding } from './acp-dialect'

const VIBE_RATE_LIMITED_CODE = -31001
const SKILL_INPUT_HINT = 'instructions for the skill'

const vibeToolMetaSchema = lazyZodSchema(() =>
  z.looseObject({
    tool_name: z.string().min(1)
  })
)

const vibeFileWriteOutputSchema = lazyZodSchema(() =>
  z.looseObject({
    file_existed: z.boolean(),
    previous_content: z.string().nullish()
  })
)

const vibeUsageLimitDataSchema = lazyZodSchema(() =>
  z.looseObject({
    reason: z.literal('usage_limit'),
    resetAt: z.string().optional()
  })
)

// Vibe emits oldText: null for every write_file; fill overwrites from rawOutput.previous_content
// so diffNullOldTextIsNewFile marks null as a new file only when rawOutput.file_existed is false.
function normalizeToolUpdate(update: ToolCallUpdate): ToolCallUpdate {
  if (!update.content?.some((block) => block.type === 'diff' && block.oldText == null)) {
    return update
  }
  const writeOutput = vibeFileWriteOutputSchema.safeParse(update.rawOutput).data
  if (writeOutput?.file_existed === false) {
    return update
  }
  const fallbackOldText =
    writeOutput?.file_existed === true ? (writeOutput.previous_content ?? '') : ''
  return {
    ...update,
    content: update.content.map((block) =>
      block.type === 'diff' && block.oldText == null
        ? { ...block, oldText: fallbackOldText }
        : block
    )
  }
}

function mistralVibePromptFailure(
  error: AcpAgentError,
  at: number
): Pick<AcpTurnEnding, 'stopReason' | 'usageLimit'> | undefined {
  if (error.code !== VIBE_RATE_LIMITED_CODE) {
    return undefined
  }
  const usageLimit = vibeUsageLimitDataSchema.safeParse(error.data).data
  const parsedReset = usageLimit?.resetAt ? Date.parse(usageLimit.resetAt) : Number.NaN
  const resetsAt = Number.isFinite(parsedReset) ? usageLimitResetsAt(parsedReset, at) : undefined
  return {
    stopReason: 'rate_limit',
    ...(resetsAt !== undefined ? { usageLimit: { resetsAt } } : {})
  }
}

export const MISTRAL_VIBE_ACP_DIALECT: AcpDialect = {
  clientCapabilities: { elicitation: { form: {} } },
  request: (method, params) =>
    method === ACP_FORM_ELICITATION_METHOD && !isAcpUrlElicitation(params)
      ? acpFormElicitationPresentation(params, { writeIns: true })
      : undefined,
  normalizeToolUpdate,
  toolName: (update) => vibeToolMetaSchema.safeParse(update._meta).data?.tool_name,
  diffNullOldTextIsNewFile: true,
  skillDescription: ({ description, input }) =>
    input?.hint === SKILL_INPUT_HINT ? description : null,
  promptFailure: mistralVibePromptFailure
}
