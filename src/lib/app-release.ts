import packageJson from "../../package.json";

export function getAppReleaseLabel() {
  const configuredLabel = process.env.NEXT_PUBLIC_RELEASE_LABEL?.trim();
  if (configuredLabel) {
    return configuredLabel;
  }

  const version = packageJson.version?.trim();
  if (!version) {
    return null;
  }

  if (version.startsWith("0.")) {
    return `Beta ${version}`;
  }

  return `v${version}`;
}
