import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { createApp } from './app.ts';

const port = Number(process.env.PORT) || 8787;
const app = createApp({
  // Finds ANTHROPIC_API_KEY, or a sign-in made with `ant auth login`.
  client: new Anthropic(),
  model: process.env.CLAUDE_MODEL?.trim() || undefined,
  pagePath: fileURLToPath(new URL('../dist/index.html', import.meta.url)),
});

// Bound to this computer only. Before hosting it anywhere, add sign-in first:
// anyone who can reach this port can spend your API credit.
createServer(app)
  .on('error', (error: NodeJS.ErrnoException) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is busy. Try PORT=8788 npm start` : error.message);
    process.exit(1);
  })
  .listen(port, '127.0.0.1', async () => {
    console.log(`ReplyPulse is running at http://localhost:${port}`);
    const status = await fetch(`http://127.0.0.1:${port}/api/status`).then((r) => r.json());
    console.log(status.live ? 'Claude is connected.' : `Using template drafts. ${status.reason}`);
  });
