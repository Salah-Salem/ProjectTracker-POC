const createNextIntlPlugin = require('next-intl/plugin');

// next-intl without i18n routing: the locale comes from the pt_locale cookie (src/i18n/request.ts).
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async rewrites() {
    // Real-time notifications: one WebSocket per tab, proxied as-is to the service hub. Route
    // handlers cannot carry a WebSocket upgrade, but external rewrites can. The handshake carries
    // the httpOnly `pt_at` cookie, which the service accepts on /hubs/* from the app's Origin only.
    // Rewrites are fixed at build time, so PT_API_BASE_URL must be set when running `next build`.
    const api = process.env.PT_API_BASE_URL ?? 'http://localhost:5112';
    return [{ source: '/bff/hubs/notifications', destination: `${api}/hubs/notifications` }];
  },
  async redirects() {
    return [{ source: '/auth/sign-in', destination: '/sign-in', permanent: true }];
  },
  async headers() {
    // Signed-in pages must not be served from the browser cache after sign-out (US1 AS5).
    const appRoutes = ['/dashboard', '/projects/:path*', '/tasks/:path*', '/my/:path*'];
    return appRoutes.map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: 'no-store' }],
    }));
  },
};

module.exports = withNextIntl(nextConfig);
