#!/usr/bin/env bash
# Remove the vero-verto plugin.
#   ./uninstall.sh                        remove it for your user
#   ./uninstall.sh --scope project DIR    remove it from DIR's shared settings
#   ./uninstall.sh --scope local DIR      remove it from DIR's local settings
#
# VeroVerto writes no files in your projects. Its counts of the languages you use (codes
# and numbers, never text) are in a JSON file of its own that Claude Code keeps under its
# configuration directory; uninstalling leaves that file in place.
# The VeroPlugins marketplace stays registered: the other Vero plugins install from it.
set -euo pipefail

MARKETPLACE="vero-plugins"
PLUGIN="vero-verto"
SCOPE="user"
DIR=""
case "${1:-}" in
  "") ;;
  --scope) SCOPE="${2:-}"; DIR="${3:-}" ;;
  *) echo "Unknown option: $1 (see the top of this script)"; exit 1 ;;
esac

command -v claude >/dev/null 2>&1 || { echo "claude CLI not found on PATH"; exit 1; }

case "$SCOPE" in
  user) DIR="$PWD" ;;
  project|local)
    [ -n "$DIR" ] || { echo "--scope $SCOPE needs the project's directory: ./uninstall.sh --scope $SCOPE DIR"; exit 1; }
    DIR="$(cd "$DIR" 2>/dev/null && pwd)" || { echo "No such directory: $DIR"; exit 1; }
    ;;
  *) echo "Unknown scope: $SCOPE (user, project or local)"; exit 1 ;;
esac

# A step that finds nothing to remove is not fatal - the plugin may never have been
# installed at this scope - but it says so rather than passing in silence.
echo "Uninstalling the plugin at $SCOPE scope (this removes its hooks module and command)..."
(cd "$DIR" && claude plugin uninstall "$PLUGIN@$MARKETPLACE" --scope "$SCOPE") \
  || echo "  (not removed: see the message above)"

echo
echo "Done. VeroVerto wrote no files in your projects and ran no commands. Its counts of the"
echo "languages you use stay in the small file Claude Code keeps for it in its configuration"
echo "folder; delete that file if you want them gone. The VeroPlugins marketplace is still"
echo "registered, for the other Vero plugins; remove it yourself if you want to:"
echo "  claude plugin marketplace remove $MARKETPLACE"
