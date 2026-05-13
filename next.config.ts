import type { NextConfig } from "next";

/** @type {import('next').NextConfig} */
const nextConfig: NextConfig = {
  reactStrictMode: false, // Disabling strict mode to help debug continuous reloads
  poweredByHeader: false,
};

// Temporarily disabling next-pwa to isolate the continuous reload issue
export default nextConfig;
