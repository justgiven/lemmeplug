import type { NextConfig } from 'next';
const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['pg', 'nodemailer'],
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
};
export default config;
