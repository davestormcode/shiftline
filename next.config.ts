import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/integrations/storm-pm/launch": ["./drizzle/0006_storm_pm_connection.sql"],
    "/integrations/storm-pm/renew": ["./drizzle/0006_storm_pm_connection.sql"],
    "/api/integrations/storm-pm/link": ["./drizzle/0006_storm_pm_connection.sql"],
  },
};

export default nextConfig;
