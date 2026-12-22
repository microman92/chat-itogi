import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PRODUCTION_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function injectProductionCsp(): Plugin {
  return {
    name: 'inject-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`,
      );
    },
  };
}

// Автономный просмотрщик собирается отдельно, без загрузчика чатов и Web Worker.
// Сайт загружает эту сборку только при сохранении HTML.
function offlineReport(): Plugin {
  const scriptId = 'virtual:offline-report';
  const styleId = 'virtual:offline-styles';
  return {
    name: 'offline-report',
    resolveId(source) {
      if (source === scriptId || source === styleId) return '\0' + source;
    },
    async load(source) {
      const styles = source === '\0' + styleId;
      if (!styles && source !== '\0' + scriptId) return;
      const result = await build({
        entryPoints: [styles ? 'src/styles/index.css' : 'src/offline.tsx'],
        outdir: 'offline',
        bundle: true,
        write: false,
        metafile: true,
        format: 'iife',
        jsx: 'automatic',
        target: 'es2020',
        charset: 'utf8',
        minify: true,
        define: { 'process.env.NODE_ENV': '"production"' },
        loader: { '.woff2': 'dataurl' },
        plugins: [{
          name: 'local-fonts',
          setup(builder) {
            builder.onResolve({ filter: /^\/fonts\// }, (args) => ({
              path: resolve('public', args.path.slice(1)),
            }));
          },
        }],
      });
      for (const path of Object.keys(result.metafile.inputs)) {
        if (!path.startsWith('node_modules/')) this.addWatchFile(resolve(path));
      }
      const licenses = styles
        ? ['public/fonts/OFL-manrope.txt', 'public/fonts/OFL-unbounded.txt', 'public/fonts/OFL-jetbrainsmono.txt']
        : ['node_modules/react/LICENSE'];
      const notices = licenses.map((path) => readFileSync(path, 'utf8')).join('\n');
      const content = (result.outputFiles[0]!.text + '\n/*\n' + notices + '\n*/').replace(/\r\n?/g, '\n');
      const hash = createHash('sha256').update(content).digest('base64');
      return 'export default ' + JSON.stringify({ content, hash });
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineReport(), injectProductionCsp()],
  worker: {
    format: 'es',
  },
  build: {
    assetsInlineLimit: 0,
  },
});
