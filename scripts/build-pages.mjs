import { writeFileSync } from 'node:fs';

// Adds the API to the built website in pages/dist, the way Cloudflare Pages expects it.
// Run by `npm run build:pages`, after Vite has built the website.
const write = (name, text) => writeFileSync(new URL(`../pages/dist/${name}`, import.meta.url), text);
// Wrangler bundles the API's source from here when it publishes.
write('_worker.js', "export { default } from '../../worker/index.ts';\n");
// Only /api/* runs the API; everything else is served as plain files.
write('_routes.json', JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }));
console.log('pages/dist is ready to publish.');
