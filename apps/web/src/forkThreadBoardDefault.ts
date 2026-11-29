import { DEFAULT_CLIENT_SETTINGS, type ClientSettings } from "@t3tools/contracts/settings";

/**
 * Fork: the thread board is on unless the user turned it off. Wraps the read of the saved client
 * settings. Every save writes every setting, so `threadBoardEnabled: false` alone is just the
 * schema's default; it is the user's choice only beside `threadBoardChosen`. The schema keeps
 * `false` so that upstream tests, which set their own settings, keep upstream's UI.
 */
export function withThreadBoardDefault(read: () => Promise<ClientSettings | null>) {
  return async (): Promise<ClientSettings> => {
    const saved = (await read()) ?? DEFAULT_CLIENT_SETTINGS;
    return saved.threadBoardChosen ? saved : { ...saved, threadBoardEnabled: true };
  };
}
