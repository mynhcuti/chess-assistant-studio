import { build } from 'vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

const STOCKFISH_FILES = [
  'stockfish-19-single.js',
  'stockfish-19-single.wasm',
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
];

function syncStockfishBinaries() {
  const srcDir = resolve(__dirname, 'node_modules/stockfish/bin');
  const destDir = resolve(__dirname, 'public/engine');
  mkdirSync(destDir, { recursive: true });

  for (const file of STOCKFISH_FILES) {
    const src = resolve(srcDir, file);
    const dest = resolve(destDir, file);
    if (!existsSync(dest)) {
      if (!existsSync(src)) {
        throw new Error(`Không tìm thấy ${file} trong node_modules/stockfish/bin. Hãy chạy "npm install" trước.`);
      }
      copyFileSync(src, dest);
    }
  }
}

async function runBuild() {
  syncStockfishBinaries();
  rmSync(resolve(__dirname, 'dist'), { recursive: true, force: true });

  console.log('1/2 Building Popup, Offscreen & Service Worker...');
  await build({
    root: __dirname,
    publicDir: 'public',
    base: './',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: resolve(__dirname, 'popup.html'),
          offscreen: resolve(__dirname, 'offscreen.html'),
          'service-worker': resolve(__dirname, 'src/background/service-worker.ts'),
        },
        output: {
          entryFileNames: (chunkInfo) => {
            if (chunkInfo.name === 'service-worker') return 'service-worker.js';
            return 'assets/[name]-[hash].js';
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
  });

  console.log('2/2 Building Content Script (self-contained IIFE)...');
  await build({
    root: __dirname,
    publicDir: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      target: 'es2022',
      sourcemap: false,
      lib: {
        entry: resolve(__dirname, 'src/content/index.ts'),
        name: 'NovaChessContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('Build completed successfully -> ./dist');
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
