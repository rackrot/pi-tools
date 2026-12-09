# @rackrot/pi-zellij

When pi runs inside zellij (0.46+), each top-level subagent (not nested, not part of a workflow) gets a stacked pane that shows its transcript. Type a line in the pane to steer the agent, or `/stop` to stop it. The pane closes 10 s after the agent finishes, and on pi shutdown.

- Needs `@tintinweb/pi-subagents` and a transcript for the agent (`output_transcript` not disabled).
- At most 4 panes at a time; extra agents are still visible in pi's own UI.
- Does nothing outside zellij or on an older zellij.
- Panes are opened with `zellij action new-pane --stacked`; the extension only activates when the `ZELLIJ` environment variable is set.
- No commands, tools or config keys. The limits above (4 panes, 10 s linger, zellij 0.46) are fixed in the source.
- Private package: it is not published to npm; load it from a checkout with `pi -e ./packages/zellij`.
