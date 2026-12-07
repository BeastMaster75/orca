import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { MISTRAL_VIBE_ACP_DIALECT } from '../acp/acp-dialects/mistral-vibe-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { agentSessionSetupFor } from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import {
  resumeInvocationFromOptions,
  type StructuredAgentSessionHistory
} from '../native-chat/conversation-adoption/structured-agent-cli-conversations'

// Chats and terminals share `$VIBE_HOME/logs/session`; Session History does not scan `mistral-vibe` rows yet.
const MISTRAL_VIBE_SESSION_HISTORY: StructuredAgentSessionHistory = {
  rowAgents: [],
  resumeAgents: ['mistral-vibe'],
  rowSessionId: (link) => link.handle.nativeId,
  parseResumeArgs: (args) =>
    resumeInvocationFromOptions(args, {
      targetless: ['-c', '--continue'],
      markers: ['--resume']
    })
}

function resolveMistralVibeHomeDir(
  env: Readonly<Record<string, string>>,
  homePath: string
): string {
  const configured = env.VIBE_HOME?.trim()
  return configured ? configured : join(homePath, '.vibe')
}

function mistralVibeInstallDirectories(
  env: Readonly<Record<string, string>>,
  homePath: string
): string[] {
  return [
    ...new Set(
      [
        env.UV_TOOL_BIN_DIR?.trim(),
        env.XDG_BIN_HOME?.trim(),
        join(homePath, '.local', 'bin')
      ].filter((dir): dir is string => Boolean(dir))
    )
  ]
}

export const MISTRAL_VIBE_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'mistral-vibe',
  command: 'vibe-acp',
  // The terminal agent's Command setting runs `vibe`, not the `vibe-acp` ACP server.
  ignoreAgentCommandSetting: true,
  args: () => [],
  env: {},
  dialect: MISTRAL_VIBE_ACP_DIALECT,
  loginCommand: agentSessionSetupFor('mistral-vibe')?.loginCommand ?? [],
  account: directoryAccountBinding('VIBE_HOME', (homePath) => join(homePath, '.vibe')),
  installDirectories: ({ env, homePath }) => mistralVibeInstallDirectories(env, homePath),
  // Checked live on 3.2.1 with session/delete, configOptions and permission modes.
  minimumVersions: ['3.2.1'],
  permissionModeConfig: {
    values: {
      ask: 'ask',
      'accept-edits': 'accept-edits',
      auto: 'smart-approve',
      'full-access': 'auto-approve'
    },
    checkAutoOffered: true
  },
  // Session discovery deletes its listing session.
  modelDiscovery: { kind: 'session', listingNamesConfiguredModel: false },
  modelConfigFiles: ({ env, homePath }) => {
    const vibeHome = resolveMistralVibeHomeDir(env, homePath)
    return [
      join(vibeHome, 'config.toml'),
      join(vibeHome, '.env'),
      join(vibeHome, 'auth_mechanism.json'),
      join(vibeHome, 'oidc_tokens.json')
    ]
  },
  // No instructions: Vibe reads only $VIBE_HOME/AGENTS.md and trusted-folder AGENTS.md; overriding VIBE_HOME loses its atomic writes.
  compaction: true,
  compactionInstructions: true,
  transcriptImport: null,
  sessionHistory: MISTRAL_VIBE_SESSION_HISTORY
}
