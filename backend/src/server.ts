import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const app = buildApp(true); // true = journaux activés

await app.listen({ port: config.PORT, host: config.HOST });
