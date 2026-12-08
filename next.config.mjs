/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: { serverComponentsExternalPackages: ['mammoth', 'pdf-parse'] },
};
export default nextConfig;
