import path from "path";

const nextConfig = {
  reactStrictMode: false,
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@": path.join(__dirname, "src"),
      "@components": path.join(__dirname, "components"),
      "@ui": path.join(__dirname, "components/ui"),
    };
    return config;
  },
};

export default nextConfig;