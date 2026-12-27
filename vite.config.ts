import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";
const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
  envDir: false,
  resolve: {
    alias: [
      {
        find: /^@classroom-tool\/api-client(\/.*)?$/,
        replacement: local("./platform/packages/api-client/src") + "$1",
      },
      {
        find: "@classroom-tool/realtime",
        replacement: local("./platform/packages/realtime/src/index.ts"),
      },
      {
        find: /^next\/navigation$/,
        replacement: local("./src/compat/navigation.ts"),
      },
      { find: /^next\/link$/, replacement: local("./src/compat/link.tsx") },
    ],
  },
  define: {
    "process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL":
      JSON.stringify("/api"),
    "process.env.NEXT_PUBLIC_CLASSROOM_TOOL_APP_ENVIRONMENT":
      JSON.stringify("test"),
    "process.env.NEXT_PUBLIC_CLASSROOM_TOOL_SYNTHETIC_AUTH_ENABLED":
      JSON.stringify("true"),
    "process.env": "{}",
  },
  oxc: { jsx: { runtime: "automatic" } },
  server: {
    fs: { strict: true },
    headers: {
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'",
    },
  },
  preview: {
    headers: {
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'",
    },
  },
});
