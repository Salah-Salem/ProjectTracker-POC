const createNextIntlPlugin = require('next-intl/plugin');

// next-intl without i18n routing: the locale comes from the pt_locale cookie (src/i18n/request.ts).
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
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
