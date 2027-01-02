# Messages and context

## Attach files

Drag, paste or pick up to 100 files. Mobile also accepts shares from other apps. Uploads start immediately on the thread's machine. Wait for them to finish before sending or reloading.

- Images allow 10 MiB each and 80 MiB total. Other files allow 50 MiB each, up to 2 GiB on web and desktop for local or direct LAN/Tailscale connections. Provider limits still apply. Most agents get a video path. [Antigravity](./providers-antigravity.md#skills-and-attachments) can send video to Gemini.
- On local desktop, **Folder…** gives the agent a path without uploading.
- When answering an agent's **question**, choose **Attach files**, paste an image or tap the mobile attachment button. Only custom answers support files. The 100-file limit covers the entire set of answers. The agent gets saved paths.
- Messages allow 120,000 characters. Pastes of 32 KiB or more become files. `Cmd/Ctrl+Shift+V` pastes inline and **skips [secret detection](./secrets.md)**.

Open a file chip to preview. **Unlock** uses the password on your device. Save a copy before the host file moves or disappears. Right-click media or long-press on mobile for save options. Pause a video for **Copy video frame**.

## Reference work

- Select reply or plan text and choose **Cite**. Select the quote to add a comment. Change live formatting in **Settings → Chat → Rich text composer**.
- Type `@` for a thread, project path or model. A mention leaves the workspace and model unchanged. Agents read referenced threads on demand. Dragging a thread from an unlinked environment attaches a transcript instead.
- On web and desktop, type `#` and a PR number or search term.

## Send while the agent is working

Choose **Settings → Chat → Follow-up behavior → Queue** for the next turn or **Steer** to change the current one where supported. For the opposite action, press `Cmd/Ctrl+Enter` (add Shift if that's your send shortcut) or long-press Send on mobile.

Find queued messages below the conversation or above the mobile composer. **Edit** preserves your draft. **Remove** cancels. **Send now** steers immediately, except for slash commands that must wait. On web and desktop, `Option/Alt+Up` at the start of the draft edits the newest queued message.

After a stop or restart, choose **Resume** in an empty composer to release paused messages. Mobile queues offline and resumes uploads on reconnect.

## Prompt stash

On web and desktop, `Cmd/Ctrl+S` stashes a draft after uploads finish. Press it in an empty composer to restore. Uploaded files require the original environment and expire after 24 hours. Choose **Attach again** if needed. Use Up and Down in an empty composer to recall sent prompts.

## Polish a draft

Choose a **Prompt polish model** in Settings under **Text generation** on web and
desktop, or under **Threads → Prompt polish** on mobile, for the connected
environment. Polish supports ChatGPT-authenticated Codex and OpenCode Go models,
and stays off until you choose one. It uses your existing provider account and
does not choose a fallback.

Use **Polish** on a typed or transcribed draft to clean up wording with recent
conversation context. Review the preview, then apply it and edit before sending.
Polish never sends the message automatically. **Restore original** is available
until you edit or send the applied draft. Cancel discards the result, although an
already-started model request may continue using your provider quota.

## Edit an earlier prompt

Choose **Edit from here** on web or desktop. **Revert and keep changes** rewinds the conversation and preserves files. **Revert files too** restores the checkpoint, **discarding your own later edits**. It requires an unshared worktree. Rewind needs provider support and can't undo external actions.

## Commands and skills

Type `/` for commands or `$` for [skills](./tools.md). Use `:skill-name` to insert editable local instructions. Start provider commands at the beginning of a message.

- `/compact` reduces context where supported. `/clear` starts a new session with earlier messages still visible.
- `/fork` starts another thread through the last completed reply. Use [side chats](./thread-sidebar.md#side-chats) for a quick question.
- If a tool change hasn't applied, run **Restart agent session** from the command palette.

## Goals

With Codex, Claude, Grok Build, and OpenCode 2.2.5+, send `/goal <criteria>` (for example, `/goal all tests in packages/api pass`) so the agent keeps working across turns until the goal is met.

- `/goal` shows the current goal; `/goal clear` removes it.
- Codex, Grok Build, and OpenCode support `/goal pause` and `/goal resume` (stopping pauses the goal).
- On Claude, stopping ends the current turn but keeps the goal active for your next message.
- Sending a new goal or `/goal resume` while working interrupts the current turn unless queued; `/goal clear` and `/goal pause` interrupt only when the agent is actively working on the goal.

## Custom models and defaults

Choose a default in **Settings → Threads** on web or desktop. A project's available default takes priority over the environment's. Without either, T3 Code tries your last selection. Add unlisted models in the provider’s **Models** section under **Settings → Providers** except for Antigravity.

Use Tab or Right Arrow to accept a suggested prompt on web and desktop, or tap the suggestion chip above the mobile composer; Escape or × dismisses. Suggestions use your plan. Disable **Settings → Threads → Suggest next prompt** to stop requests. Choose a text-generation model in **Suggestion model** under **Settings → Labs** to write suggestions with it. Antigravity then uses it for every suggestion; Claude uses it only after a turn where Claude Code sent no suggestion. Leaving it on **Thread's model** uses each agent's own model.

## Switch providers

When switching providers or resuming a fork without native history, repeat essential constraints and reattach files. The new session gets selected history, prioritizing the original request and recent turns. It can retrieve older messages. Attachments and reasoning traces don't transfer. Set `T3CODE_CONTEXT_HANDOFF_TOKEN_CAP` on the server to change the initial allowance (default 16,000 tokens, range 1,024–64,000).

## Activity log

Expand a step to inspect commands and output or **Open diff**. Under **Settings → Chat → Tool calls in chat** (**Appearance** on mobile), hide successful calls or select **Zen** to hide intermediate messages too. Approvals, questions and errors remain visible.

On web and desktop, **Settings → Chat → Screen reader announcements** reads progress. **Screen reader window title** exposes thread and project names on shared screens.

## Read replies aloud

In **Settings → Voice → Read aloud**, choose a device voice, download a model on the environment or select a paid provider. Cloud voices send reply text through your environment to that provider. Check local model licenses before commercial use. Choose **Read aloud** beside a reply to start or stop, or select text → **Read from here**. For dictation see [Voice input](./voice-input.md).

## Voice input

Dictate into the composer with the microphone button or `mod+shift+d` (web and desktop). Audio stays on-device or goes only to an environment/provider you explicitly choose in **Settings → Voice**. See [Voice input](./voice-input.md) for setup, mobile dictation, and microphone priority.

### Android transcription with a Windows PC

Use an updated server from this fork as well as the fork's Android APK. Updating
the phone alone does not update the server running on the PC. The Android APK is
available from the [fork's GitHub Releases](https://github.com/Subin-Gurung49/t3code/releases).
Keep the existing fork app installed when installing a newer APK signed with the
same key. Source setup is covered in the [development guide](../operations/00_development.md#voice-input-development-on-windows).

Install FFmpeg on the machine running the connected server. For a native Windows
server, install it in PowerShell:

```powershell
winget install --id Gyan.FFmpeg --exact
```

Alternatively, use a Windows build linked from [FFmpeg's download page](https://ffmpeg.org/download.html)
and add its `bin` directory to `PATH`. Open a new PowerShell window and check:

```powershell
Get-Command ffmpeg
ffmpeg -version
```

Fully quit and restart T3 Code after changing `PATH`. If the connected server runs
inside WSL or on a different computer, install FFmpeg there instead; installing
it only on Windows does not provide it to a Linux server.

Pair the phone with that PC's updated environment using [remote access](./remote-access.md).
The PC must remain awake and reachable. Open **Settings → Voice → Transcribe on**,
choose that environment, and confirm. Grant the phone microphone permission,
record a short phrase, then confirm to finish. Wait for text in the composer;
transcription does not send the message. The server needs internet access on first
use to download the model; it does not require a speech API key or Expo login.

If the microphone is missing, check that the phone has the fork APK, then choose
the environment under **Settings → Voice → Transcribe on**. If recording works but
transcription fails, check the connected server's version and FFmpeg installation,
then its logs. A moving waveform confirms capture, not successful transcription.
