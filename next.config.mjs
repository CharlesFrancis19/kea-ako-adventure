/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Static export: `next build` produces a fully self-contained `out/`
  // folder. That is what Capacitor packages as the native app's webDir,
  // and it can also be hosted on any static host (Vercel included).
  // The game is client-side only (localStorage demo mode + client-side
  // Firebase), so no server features are needed at runtime.
  output: "export",
  trailingSlash: true,
};

export default nextConfig;
