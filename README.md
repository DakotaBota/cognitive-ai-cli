# Cognitive AI operator tools

This repository versions the operator workflows that run alongside an installed Cognitive AI CLI. It contains the Cog-Prompt repair; the installed compiled CLI binary is not included.

Cog-Prompt boots the current memory, sends the operator request and loaded memory to local Ollama, displays the draft, and saves it only after explicit `y` or `yes`. It never executes the requested work. Failed, empty, truncated, refused, or EOF-terminated drafts are not authorized.

Requirements: Node 18+, Python 3 with its standard library, an installed `cognitive-ai` command, and local Ollama. No PromptLift Python package is needed.

The default model is the installed machine's `custome-fable:latest`, a 34.7B sparse model verified with a live CPU run. Set `COGAI_LOCAL_MODEL` to choose another installed model; a missing selection fails without fallback. The local wrapper uses `COGAI_DEV=1` consistently with `cogboot`, while respecting an explicit override. It defaults `COGAI_PROMPT_NUM_GPU=0` so draft generation can run on CPU alongside the occupied GPU. `OLLAMA_HOST` must use localhost or a loopback IP. `COGAI_PROMPT_TIMEOUT_MS` bounds generation at 240000 ms by default; operator review time is unlimited.

Install the versioned scripts and local wrapper with `bash scripts/install-local.sh`. `COGAI_INSTALL_ROOT` overrides the existing installation root, default `~/cognitive-ai`; `COGAI_BIN_DIR` overrides the wrapper directory, default `~/.local/bin`. The installer does not install or replace the core CLI.

Regression checks:

```bash
python3 -m unittest discover -s tests -p test_cog_prompt.py -v
COG_PROMPT_WRAPPER="$PWD/bin/cog-prompt" node --test tests/cog-prompt-regression.mjs
```

The tests use fake model replies, temporary stores, and a real PTY to verify approval, refusal, EOF, timeouts, failed generation, model selection, and the wrapper's local profile. They do not contact an LLM or execute the proposed task.

The shipped `bin/cog-prompt` is the verified wrapper for `/home/jdog/cognitive-ai`. The installer writes an equivalent wrapper pointing at the chosen installation root.
