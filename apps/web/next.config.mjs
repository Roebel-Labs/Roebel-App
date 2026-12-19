import path from "node:path";
import { fileURLToPath } from "node:url";

// Every published mini app is served on its own subdomain of this apex domain
// (https://<slug>.roebel.site — the chatgpt.site / lovable.site pattern). The
// domain + wildcard *.roebel.site are attached to this Vercel project. Keep the
// default in sync with src/lib/miniapp/siteDomain.ts (this file can't import TS).
const MINI_APPS_SITE_DOMAIN = process.env.MINI_APPS_SITE_DOMAIN || "roebel.site";
const MINI_APPS_SITE_APEX_RE = MINI_APPS_SITE_DOMAIN.replace(/\./g, "\\.");
const MINI_APPS_SITE_HOST_RE = `(?<slug>[a-z0-9-]+)\\.${MINI_APPS_SITE_APEX_RE}`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The Vercel build container is 4 cores / 8GB. Type-checking + ESLint over the
  // heavy crypto deps (thirdweb, snarkjs, ffjavascript, semaphore) ran the container
  // out of memory (exit 137 / SIGKILL) right after webpack compile. Move both passes
  // out of the production build — run `turbo run typecheck` / `lint` in CI instead.
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  // Vercel build hit exit 137 (OOM at the 8GB ceiling) again on 2026-07-08
  // (commit ac1c425, right at the webpack compile). This trades a bit of build
  // time for materially lower webpack memory — the documented next step after
  // the 4096MB heap cap (see package.json build script).
  //
  // webpackBuildWorker: run each webpack compiler (server, edge, client) in its
  // own worker, one after the other, so the memory of one compile is released
  // before the next starts. Next turns this on by default only when there is no
  // custom `webpack` config; ours has one, so it was off. The first production
  // build on the Hobby build machine (2 cores / 8 GB, 2026-12-03, PR #21)
  // OOM-killed at "Creating an optimized production build" without it.
  experimental: { webpackMemoryOptimizations: true, webpackBuildWorker: true },
  // The Netizen packages ship untranspiled TS source (main: src/index.ts), so
  // they must be transpiled by the app that consumes them.
  // @ortis-protocol/workspace happens to be transpiled today even without being
  // listed — but only as a side effect of this array being non-empty for an
  // unrelated package. Naming it removes that dependency on a coincidence.
  transpilePackages: [
    "@ortis-protocol/miniapp-sdk", "@ortis-protocol/workspace", "@ortis-protocol/record-client",
    "@ortis-protocol/nostr", "@ortis-protocol/protocol", "@ortis-protocol/credential-registry",
    "@roebel/card-design",
  ],
  // Keep heavy server-only packages OUT of the webpack bundle (loaded from
  // node_modules at runtime instead). @safe-global/protocol-kit pulls in
  // @safe-global/safe-deployments — multi-MB of all-chain Safe contract JSON —
  // which, when bundled, blew the 8GB build container's memory (exit 137 / OOM).
  // These are imported server-side only (safe-server.ts / api-kit.ts).
  // `typescript` is required at runtime by the AI-builder preview route (it
  // transpiles generated TSX in a node:vm); keep it external so it loads from
  // node_modules instead of being bundled.
  serverExternalPackages: [
    "pino-pretty",
    "got",
    "typescript",
    "@safe-global/protocol-kit",
    "@safe-global/api-kit",
    "@safe-global/safe-deployments",
    "@safe-global/safe-modules-deployments",
    // MCP server stack (/api/[transport]) — bundling it tipped the build back
    // into exit 137 (OOM) from ac1c425 on; server-only, load from node_modules.
    "mcp-handler",
    "@modelcontextprotocol/sdk",
    "@vercel/functions",
    // Card designer preview rendering (lib/credentials/designs/render.ts): the wasm build loads
    // its .wasm from disk next to the package, so it stays a node_modules package.
    "canvaskit-wasm",
  ],
  // The design routes read canvaskit.wasm, the curated fonts and the built-in art from disk at
  // runtime (render.ts resolves them from process.cwd()), which the tracer cannot see.
  outputFileTracingIncludes: {
    "/api/credentials/designs": [
      // The real file, not apps/web/node_modules/canvaskit-wasm: that is a pnpm symlink, and a
      // traced symlinked directory makes Vercel reject the function package.
      "../../node_modules/.pnpm/canvaskit-wasm@*/node_modules/canvaskit-wasm/bin/canvaskit.wasm",
      "../../packages/card-design/fonts/*.ttf",
      "../../packages/card-design/assets/builtin/*.png",
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        got: false,
        // react-pdf/pdfjs reference node "canvas" which is not needed in the browser
        canvas: false,
      };
    }
    // The Vercel build container is 4 cores / 8GB and this app already sits at
    // the memory ceiling (thirdweb + viem + snarkjs/ffjavascript + maci crypto,
    // most bundled because they run in client pages and can't be externalized).
    // Any marginal dependency growth tips the webpack compile into exit 137
    // (container OOM / SIGKILL) — e.g. the viem 2.47→2.53 dedupe in #18.
    // Serializing module processing (parallelism = 1) trades a slower build for
    // a much lower peak RSS, reclaiming the headroom the heap cap + memory
    // optimizations alone no longer cover. If OOM recurs, enable Vercel Enhanced
    // Builds (larger machine) — code levers are exhausted at this point.
    config.parallelism = 1;
    // @ortis-protocol/protocol is ESM TS source with `.js` import suffixes
    // (`./vorhaben.js` → vorhaben.ts). A real .js file still wins; only a
    // missing one falls back to the TS source.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".js", ".ts", ".tsx"],
    };
    return config;
  },
  async rewrites() {
    return {
      // beforeFiles: on <slug>.roebel.site EVERY path serves the app's HTML
      // (single-file apps may pushState to deep paths; a reload must not fall
      // through to the main site's pages). Must run before the filesystem, or
      // "/" would be served by the roebel.app homepage.
      beforeFiles: [
        {
          source: "/:path*",
          has: [{ type: "host", value: MINI_APPS_SITE_HOST_RE }],
          destination: "/mini/:slug",
        },
      ],
    };
  },
  async redirects() {
    return [
      // Bare roebel.site → the store. Subdomains never match (host is exact).
      {
        source: "/:path*",
        has: [{ type: "host", value: MINI_APPS_SITE_APEX_RE }],
        destination: "https://www.roebel.app/mini-apps",
        permanent: false,
      },
    ];
  },
  // Headers for Universal Links (iOS) and App Links (Android)
  async headers() {
    return [
      {
        source: '/.well-known/apple-app-site-association',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
      {
        source: '/wasm/:path*',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/wasm',
          },
        ],
      },
      {
        // Ortis Studio (Electron renderer, origin file:// or localhost) is a client of the chat
        // API. Auth is the Bearer header only; with `*` browsers never send cookies, so the
        // cookie-authenticated pairing approval stays same-origin.
        source: '/api/chat/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PATCH, PUT, DELETE, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'authorization, content-type, x-roebel-device' },
          { key: 'Access-Control-Max-Age', value: '600' },
        ],
      },
      {
        // Credential register API: same clients as the chat API (app, Ortis Studio, browser
        // pairing session); Bearer header auth only, so `*` never carries cookies.
        source: '/api/credentials/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PATCH, PUT, DELETE, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'authorization, content-type, x-roebel-device' },
          { key: 'Access-Control-Max-Age', value: '600' },
        ],
      },
      {
        // Mini-app builder API: Ortis Studio builds and publishes apps with its pairing session
        // (Bearer). Auth is headers only (Bearer / x-wallet-address); with `*` browsers never
        // send cookies, so cookie-authenticated admin calls stay same-origin.
        source: '/api/mini-apps/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PATCH, PUT, DELETE, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'authorization, content-type, x-wallet-address' },
          { key: 'Access-Control-Max-Age', value: '600' },
        ],
      },
      {
        // Mini apps served from /mini/[slug] run with an opaque origin (CSP
        // sandbox) — @font-face fetches are CORS-gated there, so the shared
        // fonts must be readable cross-origin.
        source: '/fonts/:path*',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
        ],
      },
      {
        // Self-hosted @ortis-protocol/miniapp-sdk bundle (synced from
        // packages/miniapp-sdk via `pnpm sync-web`). Imported as an ES module
        // by sandboxed /mini/[slug] apps (opaque origin) and by externally
        // hosted mini apps — must be CORS-readable everywhere.
        source: '/sdk/:path*',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
          },
        ],
      },
    ];
  },
};

// Self-hosted image only. Vercel does not set NEXT_OUTPUT, so its build keeps
// the default serverless output and the default file-tracing root. Setting
// outputFileTracingRoot on the Vercel path would change which files the
// function bundler includes.
if (process.env.NEXT_OUTPUT === "standalone") {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  nextConfig.output = "standalone";
  nextConfig.outputFileTracingRoot = repoRoot;
}

export default nextConfig;
