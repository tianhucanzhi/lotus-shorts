import { defineConfig } from "vite";
import AutoImport from "unplugin-auto-import/vite";
import Components from "unplugin-vue-components/vite";
import path from "path";
import { fileURLToPath } from "url";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import { NaiveUiResolver } from "unplugin-vue-components/resolvers";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 默认 Real-API；可用 VITE_UPSTREAM 指向任意 OpenAI 兼容网关
const upstream = process.env.VITE_UPSTREAM || "https://real-api.yunfm.cn";
const canvasServer = process.env.VITE_CANVAS_SERVER || "http://localhost:16812";

const stripOrigin = {
  configure: (proxy) =>
    proxy.on("proxyReq", (proxyReq) => proxyReq.removeHeader("origin")),
};

const officialProxy = (id, target) => ({
  [`/official/${id}`]: {
    target,
    changeOrigin: true,
    ...stripOrigin,
    rewrite: (p) => p.replace(new RegExp(`^/official/${id}`), ""),
  },
});

/**
 * @param {{ embed?: boolean }} [opts]
 * embed=true：挂到莲花 Nuxt 同一 HTTP 进程（middlewareMode），不另开端口
 */
export function createCanvasViteConfig(opts = {}) {
  const embed = !!opts.embed;

  return {
    base: "/canvas/",
    root: __dirname,
    plugins: [
      AutoImport({
        imports: [
          "vue",
          {
            "naive-ui": [
              "useDialog",
              "useMessage",
              "useNotification",
              "useLoadingBar",
            ],
          },
        ],
      }),
      Components({
        resolvers: [NaiveUiResolver()],
      }),
      vue(),
    ],
    css: {
      postcss: {
        plugins: [tailwindcss, autoprefixer],
      },
      preprocessorOptions: {
        scss: {
          // 关掉 Dart Sass legacy JS API 弃用警告（需 sass 包的 modern API）
          api: "modern",
        },
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        "@lotus/model-picker": path.resolve(__dirname, "../shared/model-picker/index.js"),
      },
    },
    envDir: __dirname,
    appType: "spa",
    ...(embed
      ? {
          // 由父进程 Nuxt 托管；API 反代也在 Nuxt/backend，此处不再开端口
          server: {
            middlewareMode: true,
            fs: {
              allow: [__dirname, path.resolve(__dirname, "../shared")],
            },
          },
        }
      : {
          server: {
            host: "0.0.0.0",
            port: process.env.PORT || 8022,
            strictPort: true,
            fs: {
              allow: [__dirname, path.resolve(__dirname, "../shared")],
            },
            proxy: {
              "/canvas-api": {
                target: canvasServer,
                changeOrigin: true,
                rewrite: (p) => p.replace(/^\/canvas-api/, "/api"),
              },
              "/v1beta": { target: upstream, changeOrigin: true, ...stripOrigin },
              "/v1": { target: upstream, changeOrigin: true, ...stripOrigin },
              "/volcengine": { target: upstream, changeOrigin: true, ...stripOrigin },
              "/qwen": { target: upstream, changeOrigin: true, ...stripOrigin },
              "/vidu": { target: upstream, changeOrigin: true, ...stripOrigin },
              "/minimax": { target: upstream, changeOrigin: true, ...stripOrigin },
              "/zhipu": { target: upstream, changeOrigin: true, ...stripOrigin },
              ...officialProxy("openai", "https://api.openai.com"),
              ...officialProxy("anthropic", "https://api.anthropic.com"),
              ...officialProxy("gemini", "https://generativelanguage.googleapis.com"),
              ...officialProxy("qwen", "https://dashscope.aliyuncs.com"),
              ...officialProxy("volcengine", "https://ark.cn-beijing.volces.com"),
              ...officialProxy("deepseek", "https://api.deepseek.com"),
              ...officialProxy("minimax", "https://api.minimaxi.com"),
              ...officialProxy("moonshot", "https://api.moonshot.cn"),
              ...officialProxy("zhipu", "https://open.bigmodel.cn"),
              ...officialProxy("vidu", "https://api.vidu.cn"),
              ...officialProxy("xiaomi", "https://api.xiaomimimo.com"),
            },
          },
        }),
  };
}

export default defineConfig(createCanvasViteConfig());
