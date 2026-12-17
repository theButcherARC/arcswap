/** @type {import('next').NextConfig} */
const nextConfig = {
  // Argon2id password hashing (Phase C2) is a native module; it
  // must stay external to the server bundle, never webpack-parsed.
  experimental: {
    serverComponentsExternalPackages: ["@node-rs/argon2"],
  },
  webpack: (config) => {
    config.externals.push("pino-pretty", "lokijs", "encoding");
    return config;
  },

  images: {
    remotePatterns: [
      { protocol: "https", hostname: "assets.coingecko.com" },
      { protocol: "https", hostname: "raw.githubusercontent.com" },
    ],
  },

  async rewrites() {
    return [
      {
        source: "/circle-api/:path*",
        destination: "https://api.circle.com/:path*",
      },
    ];
  },
};

export default nextConfig;
