import { defineConfig } from 'vitest/config';
import { build, type Plugin } from 'vite';
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

// После сборки: собирает src/sw.ts в dist/sw.js и вшивает в него список всех файлов приложения.
function swPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'stats-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    async closeBundle() {
      if (process.env.STATS_SW_BUILD) return; // вложенная сборка самого sw
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const p = join(dir, name);
          if (statSync(p).isDirectory()) walk(p);
          else if (name !== 'sw.js') files.push(relative(outDir, p).replace(/\\/g, '/'));
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      const precache = ['./', ...files.map((f) => './' + f)];
      process.env.STATS_SW_BUILD = '1';
      try {
        await build({
          configFile: false,
          logLevel: 'warn',
          define: { __PRECACHE__: JSON.stringify(precache), __VERSION__: JSON.stringify(version) },
          build: {
            outDir,
            emptyOutDir: false,
            lib: { entry: 'src/sw.ts', formats: ['es'], fileName: () => 'sw.js' },
            copyPublicDir: false,
          },
        });
      } finally {
        delete process.env.STATS_SW_BUILD;
      }
      writeFileSync(join(outDir, 'version.txt'), version + '\n');
    },
  };
}

export default defineConfig({
  // Относительные пути: приложение работает по любому адресу (leifhild.github.io/PZPPro_stats/)
  base: './',
  plugins: [swPlugin()],
  test: {
    environment: 'jsdom',
  },
});
