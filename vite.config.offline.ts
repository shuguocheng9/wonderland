import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 离线单文件构建：
 *   - 所有 webp / 字体 / 图片都内联成 data URI（assetsInlineLimit 拉满）；
 *   - 关闭 CSS 拆包、内联动态 import（GLTFLoader），保证只有一个 HTML；
 *   - base 设为 './'，file:// 下相对路径也能解析。
 * 产物 dist-offline/ 由 tools/inline-html.mjs 再合并成一个 HTML。
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist-offline',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    sourcemap: false,
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
})
