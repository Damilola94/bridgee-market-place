/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    domains: [
      'bridgee.lon1.digitaloceanspaces.com',
      'res.cloudinary.com',
      'files.shipbubble.com',
      'picsum.photos',
    ],
  },
};

module.exports = nextConfig;