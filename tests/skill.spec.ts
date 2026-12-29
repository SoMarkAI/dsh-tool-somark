/**
 * The plugin's skill against DSH's real agent registry, skill registry and filesystem provider. SoMark's own
 * skill of the same name lies in the user's skill folder, as `npx skills add` leaves it, and DSH reads that
 * folder in the agent's preset, as the desktop app does.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry, { type Agent } from '@deepseek-ai/dsh-agent'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import { createScope, type Scope } from '@deepseek-ai/dsh-scope'
import { SessionDataService } from '@deepseek-ai/dsh-session-data'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SkillRegistry, { renderSkillContent } from '@deepseek-ai/dsh-skill'
import * as SkillFilesystem from '@deepseek-ai/dsh-skill-filesystem'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as ToolSomark from '../src/index.ts'
import { PARSE_SKILL } from '../src/skill.ts'

const NAME = 'somark-document-parser'
let home: string
/** The session's folder, apart from the user's home folder as usual. */
let project: string
let ctx: Context
/** The desktop app's preset: the layer that holds the user's skill folder. */
let preset: { key: object; scope: Scope }

/** Write a skill as a folder with a SKILL.md, the way skills are installed. */
function writeSkill(root: string, name: string, description: string): void {
  mkdirSync(join(root, name), { recursive: true })
  writeFileSync(join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\nRun the script.\n`)
}

const mountPlugin = async () => ctx.plugin(ToolSomark, { service: 'oxr-free' })

/** Start a session's agent under the preset. Resolves when DSH would let its first message through. */
async function startAgent(id: string): Promise<{ agent: Agent; end: () => Promise<void> }> {
  const agent = { id, session: { id } } as unknown as Agent
  const scope = createScope(ctx, agent, { parent: preset.key })
  Object.assign(agent, { ctx: scope.ctx })
  // Not `register`: DSH 0.4.0 no longer has it.
  const leave = ctx.agents.enter(agent)
  await ctx.agents.announce(agent, 'startup')
  // DSH's order: the agent's own registrations go first, then the agent leaves the registry.
  return { agent, end: async () => { await scope.dispose(); leave() } }
}

/** The skills of one name that this agent's model is offered. */
const offered = async (scope: Agent | undefined, name = NAME, cwd = project) =>
  (await ctx.skills.list({ cwd, scope })).filter(skill => skill.name === name)

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'somark-skill-'))
  project = join(home, 'work', 'project')
  mkdirSync(join(project, '.git'), { recursive: true })
  writeSkill(join(home, '.agents', 'skills'), NAME, 'the user skill')
  writeSkill(join(home, '.agents', 'skills'), 'contract-reviewer', 'another skill')
  ctx = new Context()
  await ctx.plugin(SessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolExecutor)
  await ctx.plugin(LocalFileSystem)
  await ctx.plugin(AgentRegistry)
  const key = {}
  preset = { key, scope: createScope(ctx, key) }
})

afterEach(async () => {
  await ctx.fiber.dispose()
  rmSync(home, { recursive: true, force: true })
})

const mountSkills = async (): Promise<void> => {
  await ctx.plugin(SkillRegistry)
  await preset.scope.ctx.plugin(SkillFilesystem, { dshHome: join(home, '.dsh'), agentsHome: join(home, '.agents'), watch: false })
}

describe('the SoMark skill of the plugin', () => {
  it('takes the place of the user\'s skill before a session\'s first message', async () => {
    await mountSkills()
    await mountPlugin()
    const { agent } = await startAgent('first')
    const found = await offered(agent)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      description: PARSE_SKILL.description, source: 'runtime', invocation: { modelInvocable: true, userInvocable: true },
    })
    const loaded = await ctx.skills.get(NAME, { cwd: project, scope: agent })
    expect(renderSkillContent(loaded!)).toContain('Call the `somark_parse` tool')
    expect(renderSkillContent(loaded!)).not.toContain('Run the script.')
    // SoMark's other skills do more than parse, so they stay.
    expect((await offered(agent, 'contract-reviewer'))[0]?.description).toBe('another skill')
  })

  it('also takes the place of a copy in the project, and of the user\'s in a session in the home folder', async () => {
    writeSkill(join(project, '.agents', 'skills'), NAME, 'the project skill')
    await mountSkills()
    const { agent } = await startAgent('first')
    expect((await offered(agent))[0]).toMatchObject({ description: 'the project skill', source: 'project-agents' })
    expect((await offered(agent, NAME, home))[0]).toMatchObject({ description: 'the user skill', source: 'project-agents' })
    await mountPlugin()
    await expect.poll(async () => (await offered(agent))[0]?.source).toBe('runtime')
    expect((await offered(agent, NAME, home))[0]?.source).toBe('runtime')
  })

  it('reaches running sessions when the plugin is turned on, and gives the user\'s skill back when it is turned off', async () => {
    await mountSkills()
    const [one, two] = [await startAgent('one'), await startAgent('two')]
    expect((await offered(one.agent))[0]?.description).toBe('the user skill')
    const fiber = await mountPlugin()
    for (const { agent } of [one, two]) await expect.poll(async () => (await offered(agent))[0]?.source).toBe('runtime')

    // A session that ends first leaves nothing behind that turning the plugin off would trip over.
    await two.end()
    await fiber.dispose()
    expect((await offered(one.agent))[0]).toMatchObject({ description: 'the user skill', source: 'user-agents' })
    const later = await startAgent('later')
    expect((await offered(later.agent))[0]?.description).toBe('the user skill')
  })

  it('does not hold up a session when DSH has no skills, and is added once it has', async () => {
    await mountPlugin()
    const { agent } = await startAgent('first')
    await mountSkills()
    await expect.poll(async () => (await offered(agent))[0]?.source).toBe('runtime')
  })

  it('does not stop a session from starting when the skill cannot be added', async () => {
    await mountSkills()
    await mountPlugin()
    const broken = { id: 'broken', session: { id: 'broken' }, ctx: { inject() { throw new Error('no scope') } } } as unknown as Agent
    ctx.agents.enter(broken)
    await expect(ctx.agents.announce(broken, 'startup')).resolves.toBeUndefined()
    expect(ctx.agents.get('broken' as never)).toBe(broken)
  })

  it('names only tools that the plugin has', async () => {
    await mountPlugin()
    const named = [...`${PARSE_SKILL.description} ${PARSE_SKILL.content}`.matchAll(/`(somark_\w+)`/g)].map(match => match[1]!)
    expect(new Set(named)).toEqual(new Set(['somark_parse', 'somark_usage']))
    for (const name of named) expect(ctx.tools.get(name)).toBeDefined()
  })
})
