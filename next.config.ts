import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['exceljs', 'nodemailer', 'bcryptjs'],
};

export default nextConfig;
