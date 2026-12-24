const path = require("path");

module.exports = {
  reactStrictMode: false,
  typescript: {
    ignoreBuildErrors: true,
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@": path.join(__dirname, "src"),
      "@components": path.join(__dirname, "src/components"),
      "@ui": path.join(__dirname, "src/components/ui"),
    };
    return config;
  },
  // El front (3000) pega a /api/... y Next lo proxea a la API (3001).
  // En prod con dos dominios, seteá NEXT_PUBLIC_API_URL y el browser llama directo a la API.
  // Este rewrite queda como proxy para dev/local (API_PROXY_URL > default localhost).
  async rewrites() {
    const api = (process.env.API_PROXY_URL || "http://localhost:3001").replace(/\/$/, "");
    return [
      {
        source: "/api/:path*",
        destination: `${api}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/manifest.json",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
      {
        source: "/service-worker.js",
        headers: [{ key: "Content-Type", value: "application/javascript" }],
      },
    ];
  },
};
