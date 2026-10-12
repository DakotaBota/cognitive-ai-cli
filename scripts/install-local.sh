#!/usr/bin/env bash
set -euo pipefail
source_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
install_root="${COGAI_INSTALL_ROOT:-$HOME/cognitive-ai}"
bin_dir="${COGAI_BIN_DIR:-$HOME/.local/bin}"
if ! test -d "$install_root/scripts"; then
  printf '%s\n' "Cognitive AI installation not found: $install_root" >&2
  exit 1
fi
mkdir -p "$bin_dir"
install -m 644 "$source_dir/scripts/cog-tools.mjs" "$install_root/scripts/cog-tools.mjs"
install -m 644 "$source_dir/scripts/promptlift_local.py" "$install_root/scripts/promptlift_local.py"
{
  printf '%s\n' '#!/usr/bin/env bash' 'set -euo pipefail' 'export COGAI_DEV="${COGAI_DEV:-1}"' 'export COGAI_PROMPT_NUM_GPU="${COGAI_PROMPT_NUM_GPU:-0}"'
  printf 'exec node %q prompt "$@"\n' "$install_root/scripts/cog-tools.mjs"
} > "$bin_dir/cog-prompt"
chmod 755 "$bin_dir/cog-prompt"
printf '%s\n' "Cog-Prompt installed: $bin_dir/cog-prompt"
