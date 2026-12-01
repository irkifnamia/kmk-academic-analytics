import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["pg", "exceljs"],
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};
export default config;
