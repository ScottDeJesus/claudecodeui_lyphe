#!/bin/bash

# Auto-start CloudCLI server in background if not already running.
# This script is sourced from ~/.bashrc on sandbox shell open.

# The package bin runs the server in its own process: started through the npm-global symlink its
# command line is "node <bin dir>/cloudcli start ...", run directly it is "node .../modules/cli/cli.js
# start ...". The pattern matches both. The log is appended to: a second launch that loses the
# port race must not wipe the running server's log.
if ! pgrep -f "(/cloudcli|modules/cli/cli\.js) start" > /dev/null 2>&1; then
  nohup cloudcli start --port 3001 >> /tmp/cloudcli-ui.log 2>&1 &
  disown

  echo ""
  echo "  CloudCLI is starting on port 3001..."
  echo ""
  echo "  Forward the port from another terminal:"
  echo "    sbx ports <sandbox-name> --publish 3001:3001"
  echo ""
  echo "  Then open: http://localhost:3001"
  echo ""
fi
