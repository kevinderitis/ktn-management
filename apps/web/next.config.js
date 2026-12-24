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
  // El front (3000) pega a /api/... y Next lo proxea a la API (3001)
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:3001/api/:path*",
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
