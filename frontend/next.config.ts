import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: true,
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    // Até cinco fotos de 5 MiB, mais os demais campos e cabeçalhos multipart.
    proxyClientMaxBodySize: "27mb",
  },

  async rewrites() {
    const apiUrl = process.env.API_INTERNAL_URL ?? "http://api:8000";
    return [
      {
        source: "/api/:path*/",
        destination: `${apiUrl.replace(/\/$/, "")}/api/:path*/`,
      },
      {
        source: "/admin/:path*/",
        destination: `${apiUrl.replace(/\/$/, "")}/admin/:path*/`,
      },
      {
        source: "/static/:path*",
        destination: `${apiUrl.replace(/\/$/, "")}/static/:path*`,
      },
    ];
  },
};

export default nextConfig;
