import type { NextConfig } from 'next';

function buildContentSecurityPolicy(): string {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let supabaseOrigins = 'https://*.supabase.co wss://*.supabase.co';

  if (supabaseUrl) {
    try {
      const parsed = new URL(supabaseUrl);
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsOrigin = `${wsProtocol}//${parsed.host}`;
      supabaseOrigins = `${parsed.origin} ${wsOrigin} https://*.supabase.co wss://*.supabase.co`;
    } catch {
      // Keep default wildcard Supabase origins if env URL is malformed.
    }
  }

  // Next.js App Router injects inline hydration/flight scripts and Tailwind styles,
  // so 'unsafe-inline' is permitted for script-src/style-src while 'unsafe-eval' is omitted.
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseOrigins}`,
  ].join('; ');
}

const nextConfig: NextConfig = {
  async headers() {
    if (process.env.NODE_ENV !== 'production') {
      return [];
    }

    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Content-Security-Policy',
            value: buildContentSecurityPolicy(),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
