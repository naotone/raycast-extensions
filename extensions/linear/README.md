<p align="center">
  <img src="./assets/linear-app-icon.png" width="150" height="150" />
</p>

# Linear Multi-Workspace

Search and browse your connected Linear workspaces together in Raycast on macOS or Windows. Issue actions and forms keep their source workspace. This fork appears alongside the official Linear extension under **Linear Multi-Workspace**.

## Install the local extension

Install Git and Node.js 22.22.2 or later. Open Raycast and sign in before installing the extension.

Open a terminal in the directory where you want to keep the checkout and run these commands.

```sh
git clone --depth 1 --filter=blob:none --sparse -b naotone/feat-linear-multi-workspace https://github.com/naotone/raycast-extensions.git raycast-linear-multi-workspace
cd raycast-linear-multi-workspace
git sparse-checkout set extensions/linear
npm --prefix extensions/linear ci
npm --prefix extensions/linear run dev
```

After the build completes and **Linear Multi-Workspace** appears in Raycast, press `Ctrl+C` in the terminal. The extension is available in Raycast after the development process stops. [Raycast development guide](https://developers.raycast.com/basics/create-your-first-extension#use-your-extension)

Search for **Manage Linear Workspaces** under **Linear Multi-Workspace**. To update an existing Raycast shortcut or Quicklink, pick the matching command from this extension and use Raycast's **Copy Deeplink** action. The fork's manifest name is `linear-multi-workspace`.

## Update the local extension

When a new version is pushed to the distribution branch, open a terminal in the same `raycast-linear-multi-workspace` directory and run these commands.

```sh
git pull --ff-only
npm --prefix extensions/linear ci
npm --prefix extensions/linear run dev
```

## Connect workspaces and set a default

1. Open [Linear’s API key settings](https://linear.app/settings/account/security) in the workspace you want to connect. Create a personal API key with access to the teams and operations you plan to use.
2. In Raycast, run **Manage Linear Workspaces** and choose **Add Workspace** at the bottom of the list. Paste the key into the password field. Raycast verifies the workspace and user with Linear, then displays both names.
3. Repeat for each workspace. Search and notification commands default to **All Workspaces** when at least two are connected. Choose **Use Workspace** from a workspace's actions to start those commands with one workspace. Select **All Workspaces** and choose **Use All Workspaces for Reads** to restore the combined default.
4. Use **Update API Key** to replace a key with one from the same workspace and user. Expired or revoked keys prompt for an update. A key with restricted permissions can still use the operations Linear grants it.

In **Manage Linear Workspaces**, use **Move Workspace Higher** or **Move Workspace Lower** on a workspace to set the order used by workspace lists, groups, and pickers throughout the extension.

The extension stores keys in Raycast's encrypted LocalStorage. **Disconnect Workspace** removes its key, drafts, and cached data. Manage the key itself in Linear. Opening an issue command refreshes the organization logo for each workspace it displays. [Raycast storage](https://developers.raycast.com/api-reference/storage)

## Search, notifications, and issue actions

- In **Search Issues**, use the search bar menu to select **Grouped by Workspace**, **Updated Recently**, **Created Recently**, or a single workspace. The recent views merge issues from all connected workspaces and show the workspace name on each row. The command remembers your last all-workspace view.
- **My Issues**, **Created Issues**, and **Favorites** group results by workspace. Issue rows and detail headings show the source organization's logo. If the logo is missing or fails to load, a rounded icon shows the workspace's initials in a color assigned to that workspace. The workspace name is available on the row icon and in issue details. In **My Issues**, each workspace uses the user associated with its API key.
- **Search Projects**, **Search Documents**, **Search Custom Views**, and **Active Cycle** identify the workspace for each result or team. Where a command has a **Filter by Workspace** dropdown or action, the selection applies only to that command.
- **Notifications** and **Unread Notifications** group results by workspace. The menu shows a partial count if a workspace could not load. **Mark All as Read in [workspace]** applies to the unread items shown in that workspace. Open notifications from a workspace's menu section to see its inbox alone.
- If one workspace fails to load, results from other workspaces remain available. Issue details, comments, updates, and child views keep the source workspace of the row you opened. Two workspaces can each contain an `ENG-1`.

## Create issues and projects

With several connections, **Create Issue** and **Create Project** start with a workspace-labeled team picker. The team sets the workspace for the form. To create a multi-team project, select additional teams from that same workspace. Creating from an existing team, cycle, or parent issue uses its workspace directly. Saved drafts appear under their workspace with the draft title.

**Create Issue for Myself** and **Quick Add Comment to Issue** accept an optional **Workspace** argument. Use the organization ID or the URL key, such as `alpha` from `https://linear.app/alpha/issue/ENG-1`. Save this value in the Raycast Quicklink or shortcut for direct execution. A full Linear issue URL also determines the comment's workspace. When both are supplied, the workspace argument and URL must agree.

With several connections, a new quick issue or a comment on a short ID such as `ENG-1` opens a workspace picker with the entered title or comment intact. Closing the picker cancels the action. With one connection, the quick command runs directly. Use **Set Quick Issue Defaults** on each workspace to set its team key and status.

If Raycast supplies an older draft whose team cannot identify the original workspace, choose the workspace and reselect the team and related fields.

## Raycast AI

Use the **Linear Multi-Workspace** extension in Raycast AI. Ask to search across workspaces or name the workspace to narrow the search. The `search-workspaces` tool returns results grouped by organization, with a separate cursor and error state for each workspace. Mention searches for issues, projects, and users use the configured default scope. Issue mentions show the status beside the Issue identifier.

For a write, name the workspace, provide a full Linear URL, or select a mention. AI can use `list-workspaces` to resolve the workspace and passes the selected connection to confirmations for deletion and label changes. Mentions keep their source workspace when the default changes. Select the resource again if Raycast encounters an older mention without workspace information.
