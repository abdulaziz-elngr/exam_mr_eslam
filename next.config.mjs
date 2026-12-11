/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Language", value: "en" },
        { key: "Google", value: "notranslate" },
      ],
    }];
  },
};
