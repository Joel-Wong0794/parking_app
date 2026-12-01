// Vercel Function entry point. vercel.json rewrites every /api/* request here; Hono routes it.
import { createProductionApp } from '../src/server/main.js';

const app = createProductionApp();

export const GET = (request: Request) => app.fetch(request);
