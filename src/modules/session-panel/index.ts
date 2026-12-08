// The session panel's public surface: the one place a chat has to itself, a pane beside the talk when opened, filled by the chat's own `panel`
// command (server/modules/session-panel) and read here.
//
// SessionPanelProvider: mounted by project-workspace's `WorkspaceMain` over the chat's head and its pane; it reads the panel of
// the chat on screen once, for the parts below.
export { SessionPanelProvider } from '@/modules/session-panel/SessionPanelProvider';
// SessionPanelLayout: used by `WorkspaceMain` round the chat's pane; it draws the open panel as a pane beside the chat, with an
// edge to drag, or in the chat's place where the pane has no room for both.
export { SessionPanelLayout } from '@/modules/session-panel/SessionPanelLayout';
// SessionPanelSwitch: used by project-workspace's `ChatHead`, as the toggle that opens the panel and puts it away.
// useSessionPanelBack: used by `ChatHead`, whose back arrow puts an open panel away before it leaves the chat.
export { SessionPanelSwitch } from '@/modules/session-panel/SessionPanelSwitch';
export { useSessionPanelBack } from '@/modules/session-panel/context/sessionPanelContext';
// SessionFollowups: the chat's follow-ups beside the talk. Its consumer is project-workspace's `ChatDesk`, which stands them in
// the chat's side column at a desk.
export { SessionFollowups } from '@/modules/session-panel/SessionFollowups';
// SessionFollowupsSwitch: used by project-workspace's `ChatHead`, beside the panel's switch: it shows and hides the follow-ups
// in that column, and opens them as a window where there is no column.
export { SessionFollowupsSwitch } from '@/modules/session-panel/SessionFollowupsSwitch';
// SessionPanelMark and panelShownIdOf: used by the chat module's transcript (`ChatMessagesPane`), which marks the turn where the
// chat put a version on its panel.
export { SessionPanelMark } from '@/modules/session-panel/SessionPanelMark';
export { panelShownIdOf } from '@/modules/session-panel/panelMark';
