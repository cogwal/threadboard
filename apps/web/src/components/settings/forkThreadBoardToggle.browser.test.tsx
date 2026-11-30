import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import "../../index.css";
import { ensureClientSettingsHydrated, getClientSettings } from "../../hooks/useSettings";
import { LabsSettingsPanel } from "./LabsSettingsPanel";
import { SettingsScopeProvider } from "./SettingsScopeContext";

it("marks the Thread board toggle as the user's choice, so turning it off sticks", async () => {
  await ensureClientSettingsHydrated();
  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <LabsSettingsPanel />
    </SettingsScopeProvider>,
    { router: "/settings/labs" },
  );
  const toggle = screen.getByRole("switch", { name: "Thread board" });
  await expect.element(toggle).toBeChecked();

  await toggle.click();

  await expect.element(toggle).not.toBeChecked();
  expect(getClientSettings()).toMatchObject({
    threadBoardEnabled: false,
    threadBoardChosen: true,
  });
});

it("hides Labs' guest links in a build without T3 Connect", async () => {
  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <LabsSettingsPanel />
    </SettingsScopeProvider>,
    { router: "/settings/labs" },
  );
  await expect.element(screen.getByRole("switch", { name: "Thread board" })).toBeVisible();
  expect(screen.getByRole("switch", { name: "Guest links" }).query()).toBeNull();
});
