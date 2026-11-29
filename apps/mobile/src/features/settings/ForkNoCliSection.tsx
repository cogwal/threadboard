// Fork-only (cogwal/threadboard). Upstream's update check looks up official T3 Code releases.
import { FORK_RELEASES_URL } from "@t3tools/shared/forkCli";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { ListActionRow as SettingsActionRow } from "../../components/ui/ListActionRow";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { SettingsSection } from "./components/SettingsSection";

/** Where upstream offers to update a server: how to do it instead. */
export function ForkNoCliSection() {
  const gt = useGT();
  return (
    <SettingsSection title={gt("Updates")}>
      <View className="p-4">
        <Text className="text-sm text-foreground-muted">
          {gt(
            "Threadboard doesn't publish a CLI. Update by installing the latest release on that machine.",
          )}
        </Text>
      </View>
      <SettingsActionRow
        icon="arrow.up.circle"
        label={gt("Open releases")}
        onPress={() => void tryOpenExternalUrl(FORK_RELEASES_URL)}
      />
    </SettingsSection>
  );
}
