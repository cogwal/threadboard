import { describe, expect, it } from "vite-plus/test";

import { filterAvailableSettingsSearchItems } from "./settingsSearch";

describe("fork usage data", () => {
  it("offers no privacy policy row in settings search", () => {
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
  });
});
