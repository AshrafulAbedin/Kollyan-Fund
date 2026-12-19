import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Copies the files from the latest Nhost backup into the FILES KV namespace, keyed by file id.
// Local dev store:  node scripts/migrate-files-kv.mjs --local
// Deployed store:   node scripts/migrate-files-kv.mjs --remote   (after `npx wrangler login`)
const target = process.argv.includes('--remote') ? '--remote' : process.argv.includes('--local') ? '--local' : null;
if (!target) throw new Error('Pass --local or --remote.');
// Relative paths: with a shell on Windows, the space in the project folder's name would split arguments.
const dir = join('backup', (await readdir(resolve('backup'))).sort().at(-1));
const assets = JSON.parse(await readFile(join(dir, 'tables', 'public.assets.json'), 'utf8')).filter(a => a.path);
const types = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
for (const asset of assets) {
  const key = asset.path.split('/')[1].split('.')[0];
  const ext = asset.path.split('.').pop().toLowerCase();
  // npx needs a shell on Windows; every argument here comes from the backup's own ids, checked below.
  if (!/^[0-9a-f-]{36}$/i.test(key) || !types[ext]) throw new Error(`Unexpected path ${asset.path}`);
  execFileSync('npx', ['wrangler', 'kv', 'key', 'put', key, '--binding', 'FILES', '--path', join(dir, 'files', key), target],
    { stdio: 'inherit', shell: process.platform === 'win32' });
  console.log(`stored ${asset.title} (${key})`);
}
console.log(`${assets.length} files copied to ${target.slice(2)} KV.`);
