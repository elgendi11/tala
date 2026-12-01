export function getAppVersion(): string {
  const envVer = process.env.APP_VERSION?.trim();
  if (envVer) return envVer;
  return process.env.npm_package_version?.trim() || '1.0.0';
}

