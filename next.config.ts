import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // External packages that should be handled by Node.js rather than bundled
  serverExternalPackages: [
    'tiktoken',
    '@qdrant/js-client-rest',
    'openai'
  ],
  
  // Turbopack configuration for WASM and external packages
  turbopack: {
    resolveAlias: {
      // Help resolve tiktoken WASM files
      'tiktoken/encoders/cl100k_base.js': 'tiktoken/encoders/cl100k_base.js',
    },
  },
  
  // Only apply webpack config when NOT using Turbopack (fallback)
  webpack: (config, { dev, isServer, webpack }) => {
    // Only apply webpack config if Turbopack is not being used
    if (!process.env.TURBOPACK && isServer) {
      config.experiments = config.experiments || {};
      config.experiments.asyncWebAssembly = true;
      
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
      };
    }
    
    return config;
  },
};

export default nextConfig;
