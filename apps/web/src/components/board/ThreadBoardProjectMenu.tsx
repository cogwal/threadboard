import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArchiveIcon, ArchiveRestoreIcon, EllipsisIcon, SettingsIcon } from "lucide-react";

import { useProjectGroupUpdate } from "../../hooks/useProjectGroupUpdate";
import { useClientSettings } from "../../hooks/useSettings";
import {
  getSidebarProjectSettingsKey,
  type SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { useProjects } from "../../state/entities";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { stackedThreadToast, toastManager } from "../ui/toast";

/**
 * A swimlane's project actions: archive (with Undo) or unarchive, and the project's settings.
 * Archiving is upstream's: the project leaves the pickers, its threads and files are kept.
 */
export function ThreadBoardProjectMenu(props: { group: SidebarProjectSnapshot }) {
  const gt = useGT();
  const navigate = useNavigate();
  const projects = useProjects();
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const { updateProjectGroup, canOrganizeProjectGroup } = useProjectGroupUpdate();
  const { group } = props;
  const name = group.displayName;

  const setArchived = async (archived: boolean) => {
    const result = await updateProjectGroup(
      group.memberProjects,
      { archived },
      archived ? gt("Failed to archive project") : gt("Failed to unarchive project"),
    );
    if (result._tag !== "Success" || !archived) return;
    toastManager.add(
      stackedThreadToast({
        type: "success",
        // Long enough to reach Undo; the board's undo notices wanted about this much.
        timeout: 8_000,
        title: gt("Archived {project}", { project: name }),
        description: gt("Its threads and files are kept. Unarchive it in its settings."),
        actionProps: { children: gt("Undo"), onClick: () => void setArchived(false) },
      }),
    );
  };

  return (
    <Menu>
      <MenuTrigger
        render={<Button size="icon-xs" variant="ghost" />}
        aria-label={gt("Project actions for {project}", { project: name })}
      >
        <EllipsisIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        {canOrganizeProjectGroup(group.memberProjects) ? (
          <MenuItem onClick={() => void setArchived(!group.archived)}>
            {group.archived ? (
              <>
                <ArchiveRestoreIcon aria-hidden />
                {gt("Unarchive project")}
              </>
            ) : (
              <>
                <ArchiveIcon aria-hidden />
                {gt("Archive project")}
              </>
            )}
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() =>
            void navigate({
              to: "/projects/$projectKey",
              params: {
                projectKey: getSidebarProjectSettingsKey(group, groupingSettings, projects),
              },
            })
          }
        >
          <SettingsIcon aria-hidden />
          {gt("Project settings")}
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
