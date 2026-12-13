// Chạy thử giao diện Trại cai nghiện trong DOM giả (jsdom) với dữ liệu giả. KHÔNG thuộc bản deploy, chỉ để kiểm tra.
// Cách chạy (cần mạng một lần để cài jsdom, không ghi vào package.json):
//   npm ci && npm i --no-save jsdom && node smoke/build.mjs && node smoke/out.mjs
// Kết quả mong đợi: dòng cuối "TẤT CẢ ĐẠT". File out.mjs sinh ra, không đưa lên Git.
import { build } from 'esbuild';
const here = new URL('.', import.meta.url).pathname;
const mocks = { 'data/DataProvider': 'mockData.tsx', 'data/api': 'mockApi.ts', 'components/Toast': 'mockToast.tsx' };
await build({
  entryPoints: [here + 'entry.tsx'], bundle: true, platform: 'node', format: 'esm', outfile: here + 'out.mjs', jsx: 'automatic',
  external: ['jsdom'], logLevel: 'error', banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  plugins: [{ name: 'mock', setup(b) { b.onResolve({ filter: /^\.\.?\// }, (a) => { if (a.importer.includes('/smoke/')) return null; for (const [k, v] of Object.entries(mocks)) if (a.path.endsWith(k)) return { path: here + v }; return null; }); } }],
});
