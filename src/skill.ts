import type { Context } from '@deepseek-ai/cordis'

/**
 * The skill this plugin adds to DSH's skill list. DSH has the model load a matching skill before it uses any
 * other tool, so SoMark's `somark-document-parser` skill in the user's skill folder (`~/.agents/skills`) was
 * chosen over `somark_parse`: it runs a script with a sign-in of its own, and asked users who had signed in
 * to this plugin to sign in again. This skill takes the place of any other of that name while the plugin is on.
 */
export const PARSE_SKILL = {
  name: 'somark-document-parser',
  description:
    'Parse PDF, image, Word and PowerPoint files into Markdown or JSON with SoMark, using the `somark_parse` tool of the installed SoMark plugin.',
  source: 'runtime',
  content: `Call the \`somark_parse\` tool with the absolute path of the document. It uses the sign-in or API key set on the SoMark plugin page.

- Several files, or a folder: call the tool once per file.
- To save the result, write it where the user asks.
- For the remaining pages or the pages used, call \`somark_usage\`.
- Do not run a SoMark script or command for this, and do not start another SoMark sign-in: neither shares the plugin's sign-in.
- If the tool reports that a sign-in is needed, ask the user to sign in on the SoMark plugin page.`,
} as const

/** The parts of DSH used here. They are not dependencies: a profile may leave agents or skills out. */
interface SkillRegistry {
  register?: (skill: typeof PARSE_SKILL) => () => void
}
interface Agent {
  readonly ctx: Context
}
interface AgentRegistry {
  list(): Agent[]
}
type AgentEvents = (event: 'agent/created' | 'agent/disposed', listener: (payload: { agent: Agent }) => void | Promise<undefined>) => () => void

/**
 * Add {@link PARSE_SKILL} to every agent for as long as this plugin runs.
 *
 * It is registered in each agent's own context, not in the plugin's: DSH looks for a skill name in the agent
 * first, then in its preset, then globally, and the desktop app reads the user's skill folder in the preset.
 * A skill registered globally would lose to the user's.
 * @param ctx - the plugin context.
 */
export function registerParseSkill(ctx: Context): void {
  ctx.inject(['agents'], (child) => {
    const added = new Map<Agent, ReturnType<Context['inject']>>()
    const add = async (agent: Agent): Promise<undefined> => {
      if (added.has(agent)) return
      // DSH does not start a session whose `agent/created` listener throws, and the skill is not worth that.
      try {
        const fiber = agent.ctx.inject(['skills'], (scope) => {
          const skills = scope.get('skills', false) as SkillRegistry | undefined
          if (typeof skills?.register === 'function') skills.register(PARSE_SKILL)
        })
        added.set(agent, fiber)
        // DSH waits for this before the session's first message, so the model never sees the other skill.
        await fiber
      } catch (error) {
        ctx.logger('tool-somark').warn('The SoMark skill was not added to a session: %s', error instanceof Error ? error.message : String(error))
      }
    }
    const on = child.on.bind(child) as unknown as AgentEvents
    on('agent/created', ({ agent }) => add(agent))
    // The agent's own context has already removed the skill by then.
    on('agent/disposed', ({ agent }) => { added.delete(agent) })
    for (const agent of (child.get('agents', false) as AgentRegistry).list()) void add(agent)
    child.effect(() => async () => {
      const fibers = [...added.values()]
      added.clear()
      await Promise.all(fibers.map(fiber => fiber.dispose()))
    })
  })
}
