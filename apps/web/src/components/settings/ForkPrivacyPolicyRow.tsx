import type { ComponentProps } from "react";

import { FORK_COLLECTS_USAGE_DATA } from "../../forkUsageData";
import { SettingsRow } from "./settingsLayout";

/** Upstream's row links T3's privacy policy and describes data this fork does not collect. */
export function ForkPrivacyPolicyRow(props: ComponentProps<typeof SettingsRow>) {
  return FORK_COLLECTS_USAGE_DATA ? <SettingsRow {...props} /> : null;
}
