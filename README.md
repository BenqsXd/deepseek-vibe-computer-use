# Deepseek Vibe Computer Use

Desktop automation for Mistral Vibe, powered by DeepSeek Harness. Native MCP tools, a TypeScript `cua` API, accessibility trees, screenshots, retained program state, and pointer and window-border feedback. Built on the original `cua-mcp` runtime rather than a reimplementation.

## Runtime

- `@deepseek-ai/dsh` pinned to `0.4.1-alpha.1`, matching source commit `c66d0951286d8351e85186dc50d660ae2703ba4c`.
- Node pinned to `24.22.3` for DSH.
- Node on `PATH` hosts the launcher, installer, and test runner. DSH itself runs on the pinned Node runtime. npm is required for installation.
- Dependencies install under `PLUGIN_DATA/runtime` (`~/.vibe/plugin-data/deepseek-computer-use/runtime` for this user plugin), not in the plugin package. This keeps the package below Vibe’s 256 MB / 10,000-file pin limits.
- An interactive desktop session is required. The npm Windows package includes the win-x64 helper. Windows ARM64 needs a matching `helperPath` in the DSH profile.
- Pointer and target-border visuals use `profile/animations.patch.yml` and the native `dsh-cua-animator`. `npm run install:runtime` builds the animator with an existing .NET 10 SDK on Windows or Swift toolchain on macOS and verifies its SHA-256 build record. It does not download a toolchain automatically.

## Requirements

- Mistral Vibe 3.1.5 or newer, Node.js and npm on `PATH`, and an interactive desktop session.
- Windows x64 or macOS. Windows ARM64 requires a matching `helperPath` in the DSH profile.
- .NET 10 SDK on Windows or the Swift toolchain on macOS to build the pointer and border animator. The installer does not download a toolchain automatically.
- .NET Framework `csc` on `PATH`, or `CSC_PATH` set to its executable, only for the optional Windows desktop test fixture.

## Install

1. Clone the plugin into Vibe’s user plugin directory:

   ```sh
   git clone https://github.com/BenqsXd/deepseek-vibe-computer-use.git "$HOME/.vibe/plugins/deepseek-computer-use"
   ```

2. If `~/.vibe/config.toml` has an `enabled_plugins` list, append `"deepseek-computer-use"` to it. The plugin ID is unchanged for compatibility:

   ```toml
   enabled_plugins = ["deepseek-computer-use"]
   ```

3. Install the pinned runtime and animator:

   ```sh
   cd "$HOME/.vibe/plugins/deepseek-computer-use"
   npm run install:runtime
   ```

   Dependencies install under `PLUGIN_DATA/runtime`; `node_modules` and the local .NET SDK are not committed. Close every Vibe session using the plugin before reinstalling; native helper files can be locked, and a failed reinstall is detected on the next run.

4. Start a new Vibe session. CLI/editor users can use `/reload-plugins` where available.

5. Verify by loading the `deepseek-computer-use:computer-use` skill and calling `cua_get_api_reference`. The expected tools are `cua_get_api_reference`, `cua_run_code`, and `cua_reset`.

The plugin contributes MCP server `deepseek_computer_use` and skill `deepseek-computer-use:computer-use`.

## Consent boundary

Vibe 3.1.5 does not answer MCP elicitation requests. This plugin therefore sets `DSH_CUA_CONSENT=allow` and uses Vibe tool approval plus the skill's confirmation rules as the consent boundary. DSH per-app elicitation prompts and saved app grants are bypassed. `allow` is not user permission; read the skill before every Computer Use task and never use auto-approve to bypass it.

## Tools

- `cua_get_api_reference`: complete provider-specific `cua` API reference.
- `cua_run_code`: serialized TypeScript programs with retained per-connection state and `inspect(...)` text/image output.
- `cua_reset`: cancel the running program and clear program state while preserving the Agent and native connection.

The skill and `skills/computer-use/cua-api-reference.md` cover discovery, app/window lifecycle, accessibility, actions, screenshots, pointer and keyboard input, held-input cleanup, and Windows limits. `skills/computer-use/animations.md` covers the click-through target border and virtual pointer. `skills/computer-use/computer-use-safety.md` is the original DSH safety instruction set, hash-verified against source.

## Tests

```sh
npm test
```

Runs MCP schema/reference checks and the plugin launcher handshake. No desktop fixture is needed.

```sh
npm run test:animator
```

Runs the native animator checks without opening overlay windows.

```sh
npm run test:desktop
```

Runs the complete real Windows suite: discovery, accessibility, actions, text, keyboard, paste, pointer, drag, scroll, screenshots, system input, launch/show, retained state, reset, cancellation, timeouts, serialization, workspace behavior, error projection, and native pointer/border animator checks.

**Desktop tests require an explicit user handover.** They compile and start only the dedicated `DSH CUA Test Fixture` and native animator test windows, move the real pointer and focus inside those test windows, and use the clipboard with a guard that restores the original object without exposing it. Visual proof uses overlay-presence checks and DSH’s native GPU border pixel tests, not full-desktop image capture. Set `DSH_CUA_TEST_HANDOVER=1` only after the user explicitly approves the handover. Set `CSC_PATH` if `csc` is not on `PATH`. The runner stops all fixture processes afterward. Do not run it while the user is busy.

Individual scripts are under `tests/`. Reports are written under `tests/.state/` and ignored by git.

## Upstream diagnostics

DSH `0.4.1-alpha.1` can print `approval ... missing systemPrompt` because that row does not activate, and `File sandbox enforcement is partial on this host.` The plugin does not hide or alter these upstream behaviors. Test reports record them and the actual workspace-boundary result.

The pinned animator dependency `System.Text.Json 11.0.0` restores with NU1903 warnings for GHSA-jhxf-6qff-p2jg and GHSA-mr7c-36pq-2g89, both high-severity denial-of-service issues fixed in `11.0.1`; the latter is an unbounded property-name cache. The animator parses JSON instructions from the trusted host plug-in, not from arbitrary desktop content. The dependency remains pinned for source parity; do not claim the advisories are fixed.
