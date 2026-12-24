import { describe, expect, it } from "vite-plus/test";

import { filterAvailableSettingsSearchItems } from "./settingsSearch";

describe("fork usage data", () => {
  it("hides usage reporting and the privacy policy in settings search", () => {
    const ids = filterAvailableSettingsSearchItems({
      hasCloudPublicConfig: true,
      hasEnvironment: true,
      hasProviderSettingsEnvironment: true,
      canManageLocalBackend: true,
      localEnvironmentDisabled: false,
      hasPrimaryEnvironment: true,
      isWslSettingsRowVisible: true,
      hasThreadAutoSettlement: true,
    }).map((item) => item.id);
    expect(ids).toContain("open-source-licenses");
    expect(ids).not.toContain("privacy-policy");
    expect(ids).not.toContain("telemetry");
    expect(ids).toContain("telemetry-export");
  });
});
