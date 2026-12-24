// Lets Claude, or any app that speaks MCP, ask the Krys running on this computer. Built into ask-krys.mjs with: npm run door
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import a2a from './a2a.js';
const server = new McpServer({ name: 'krys', version: '1.0.0' }, { instructions: "Krys is the user's personal companion on this computer. It knows the user, sees their screen and can use their apps, with their approval. Ask it for help with things only it can do or know." });
let krys = null, at = '';
server.registerTool('ask_krys', { title: 'Ask Krys', description: "Ask Krys, the user's personal companion on their own computer, for help: a question about the user or their computer, or something to do there, such as looking at the screen, using an app or typing. Write the whole request; Krys doesn't see your conversation. The user is asked before anything is done, so an answer can take a few minutes.",
  inputSchema: z.object({ message: z.string().describe('The whole request in plain words'), who: z.string().optional().describe('Your name, as the user knows you') }), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true } },
  async ({ message, who }) => {
    const say = (text, isError) => ({ content: [{ type: 'text', text }], ...(isError ? { isError } : {}) });
    try {
      const d = JSON.parse(readFileSync(process.env.KRYS_DOOR, 'utf8')); if (!krys || at !== d.url + d.token) { krys = new a2a.Agent({ url: d.url, token: d.token }); at = d.url + d.token; } krys.who = who || server.server.getClientVersion?.()?.name || 'Claude';
      return say(await krys.ask(message));
    } catch (e) { krys = null; return say(e.code === 'ENOENT' || /reach|fetch|agent at/i.test(e.message) ? "Krys isn't open on this computer, or isn't letting other AIs in. Ask the user to open it; the switch is under Connections." : e.message, true); }
  });
await server.connect(new StdioServerTransport());
