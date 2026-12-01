import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import type { UserConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const pagesRoot = resolve(root, 'src/pages');
const base = '/lunch-bites/';
const capabilityPageFiles = readdirSync(pagesRoot).filter((file) => file.endsWith('.html'));
const capabilityPageRoutes = new Map(
  capabilityPageFiles.map((file) => [`${base}${file}`, `${base}src/pages/${file}`]),
);

const config: UserConfig = {
  base,
  plugins: [
    {
      name: 'capability-page-routes',
      enforce: 'post',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          if (request.url) {
            const [pathname, query = ''] = request.url.split('?');
            const sourcePath = capabilityPageRoutes.get(pathname);
            if (sourcePath) {
              request.url = `${sourcePath}${query ? `?${query}` : ''}`;
            }
          }
          next();
        });
      },
      generateBundle(_options, bundle) {
        for (const file of capabilityPageFiles) {
          const nestedPath = `src/pages/${file}`;
          const pageAsset = bundle[nestedPath];
          if (pageAsset?.type === 'asset') {
            this.emitFile({
              type: 'asset',
              fileName: file,
              source: pageAsset.source,
            });
            delete bundle[nestedPath];
          }
        }
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        ...Object.fromEntries(
          readdirSync(root)
            .filter((file) => file.endsWith('.html'))
            .map((file) => [file.replace(/\.html$/, ''), resolve(root, file)]),
        ),
        ...Object.fromEntries(
          capabilityPageFiles.map((file) => [file.replace(/\.html$/, ''), resolve(pagesRoot, file)]),
        ),
      },
    },
  },
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  return {
    ...config,
    define: {
      __OAUTH_CLIENT_ID__: JSON.stringify(env.OAUTH_CLIENT_ID ?? ''),
      __OAUTH_REDIRECT_URI__: JSON.stringify(env.OAUTH_REDIRECT_URI ?? ''),
    },
  };
});