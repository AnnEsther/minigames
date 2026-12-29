// Rebuilds src/games/sugar-trail/levels/levels.json from scripts/pictures.ts.
//   npm run levels              every picture
//   npm run levels -- cat owl   only these; the others are kept as they are
import { fork } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const file = `${root}/src/games/sugar-trail/levels/levels.json`;

if (process.send) {
  const server = await createServer({
    root, configFile: false, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
  });
  const { searchLevel, pictureIds } = await server.ssrLoadModule('/scripts/search-level.ts');
  process.on('message', (index) => {
    if (index === null) process.disconnect();
    else process.send({ level: searchLevel(index) });
  });
  process.on('disconnect', () => void server.close());
  process.send({ ids: pictureIds });
} else {
  const only = process.argv.slice(2);
  const levels = only.length && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).filter((l) => !only.includes(l.id)) : [];
  let jobs = null;
  // Largest pictures come last in the list and take longest, so hand those out first.
  const workers = Math.max(1, Math.min(6, availableParallelism() - 2));
  await Promise.all(Array.from({ length: workers }, () => new Promise((done, fail) => {
    const worker = fork(fileURLToPath(import.meta.url), { cwd: root });
    worker.on('message', ({ ids, level }) => {
      jobs ??= ids.map((_, i) => i).filter((i) => !only.length || only.includes(ids[i]));
      if (level) {
        levels.push(level);
        console.log(`${level.name}: ${Math.round(level.winRate * 100)}% careless wins, ${level.solution.length} boxes`);
      }
      worker.send(jobs.pop() ?? null);
    });
    worker.on('exit', (code) => (code ? fail(new Error(`Worker stopped with code ${code}`)) : done()));
  })));
  // Easiest first; smaller pictures first among equals. Ids, not positions, are what progress is saved under.
  levels.sort((a, b) => b.winRate - a.winRate || a.cells.length - b.cells.length);
  writeFileSync(file, `[\n${levels.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
}
