import type { Context } from '@deepseek-ai/cordis';
/**
 * The skill this plugin adds to DSH's skill list. DSH has the model load a matching skill before it uses any
 * other tool, so SoMark's `somark-document-parser` skill in the user's skill folder (`~/.agents/skills`) was
 * chosen over `somark_parse`: it runs a script with a sign-in of its own, and asked users who had signed in
 * to this plugin to sign in again. This skill takes the place of any other of that name while the plugin is on.
 */
export declare const PARSE_SKILL: {
    readonly name: "somark-document-parser";
    readonly description: "Parse PDF, image, Word and PowerPoint files into Markdown or JSON with SoMark, using the `somark_parse` tool of the installed SoMark plugin.";
    readonly source: "runtime";
    readonly content: "Call the `somark_parse` tool with the absolute path of the document. It uses the sign-in or API key set on the SoMark plugin page.\n\n- Several files, or a folder: call the tool once per file.\n- To save the result, write it where the user asks.\n- For the remaining pages or the pages used, call `somark_usage`.\n- Do not run a SoMark script or command for this, and do not start another SoMark sign-in: neither shares the plugin's sign-in.\n- If the tool reports that a sign-in is needed, ask the user to sign in on the SoMark plugin page.";
};
/**
 * Add {@link PARSE_SKILL} to every agent for as long as this plugin runs.
 *
 * It is registered in each agent's own context, not in the plugin's: DSH looks for a skill name in the agent
 * first, then in its preset, then globally, and the desktop app reads the user's skill folder in the preset.
 * A skill registered globally would lose to the user's.
 * @param ctx - the plugin context.
 */
export declare function registerParseSkill(ctx: Context): void;
