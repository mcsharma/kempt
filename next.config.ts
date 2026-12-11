import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Type-checks every <Link href> and redirect() target against the real routes.
  typedRoutes: true,
  // The app has no home page yet. Redirect here, not in a page: redirect() during
  // prerender is reported as an error with cacheComponents.
  redirects() {
    return [{ source: "/", destination: "/repositories", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
