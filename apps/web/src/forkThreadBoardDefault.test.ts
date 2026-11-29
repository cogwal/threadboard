import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  __resetClientSettingsPersistenceForTests,
  ensureClientSettingsHydrated,
  getClientSettings,
  persistClientSettingsPatch,
} from "./hooks/useSettings";

const STORAGE_KEY = "t3code:client-settings:v1";
const stored = new Map<string, string>();

/** What a reload does: drop the in-memory settings and read the saved ones again. */
async function startApp() {
  __resetClientSettingsPersistenceForTests();
  await ensureClientSettingsHydrated();
  return getClientSettings().threadBoardEnabled;
}

describe("the thread board default", () => {
  beforeEach(() => {
    stored.clear();
    const localStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    };
    vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage }));
  });

  afterEach(() => {
    __resetClientSettingsPersistenceForTests();
    vi.unstubAllGlobals();
  });

  it("is on for a new profile, without saving anything", async () => {
    expect(await startApp()).toBe(true);
    expect(stored.size).toBe(0);
  });

  it.each([
    ["saved settings without the board", { wordWrap: false }],
    ["the old default, saved with another setting", { threadBoardEnabled: false }],
    ["a board that was turned on", { threadBoardEnabled: true }],
  ])("is on for %s", async (_, saved) => {
    stored.set(STORAGE_KEY, JSON.stringify(saved));
    expect(await startApp()).toBe(true);
  });

  it("applies to settings the desktop app saved", async () => {
    const saved = { ...DEFAULT_CLIENT_SETTINGS, threadBoardEnabled: false };
    const getClientSettings = vi.fn(async () => saved);
    Object.assign(window, { desktopBridge: { getClientSettings } });
    expect(await startApp()).toBe(true);

    getClientSettings.mockResolvedValue({ ...saved, threadBoardChosen: true });
    expect(await startApp()).toBe(false);
  });

  it("stays off once the user turns it off, and comes back when turned on", async () => {
    await startApp();

    await persistClientSettingsPatch({ threadBoardEnabled: false, threadBoardChosen: true });
    expect(getClientSettings().threadBoardEnabled).toBe(false);
    expect(await startApp()).toBe(false);
    await persistClientSettingsPatch({ wordWrap: false });
    expect(await startApp()).toBe(false);

    await persistClientSettingsPatch({ threadBoardEnabled: true, threadBoardChosen: true });
    expect(await startApp()).toBe(true);
  });
});
