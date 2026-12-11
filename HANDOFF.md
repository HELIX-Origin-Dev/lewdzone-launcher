# HANDOFF — LZ Launcher

## Current checkpoint

- Branch: `feat/lz-launcher-nextjs-profiles`; last pushed commit: `de2a845` (`Add profile and community features`).
- Follow-up work is uncommitted. The current worktree includes profile/auth changes, unified favorites, reviews, game requests, and Game Detail presentation refinements.
- User asked to pause between implementation steps to test the app. After the current documentation update, stop for user testing before continuing with additional code changes.
- The ignored root `session.json` is only a local reference; it is not app input and must not be read, staged, or bundled.

## Current implementation state

- Favorites are combined across the local library and LewdZone account, with bidirectional sync.
- Game ratings/reviews and in-app game request browsing/voting are implemented.
- Game Detail refinements in the working tree cap visible tags, link to per-game Discussions and Help hubs instead of embedding forum cards, and compact the review/comment UI. These latest presentation edits have not yet been verified or user-tested.
- A version dropdown is still present in Game Detail and conflicts with the user's latest direction. Remove it; use version metadata to detect updates instead.
- The existing Library “Check Updates” action compares version strings. Reinstall/update uses the existing Smart Install flow, which backs up saves and preserves local save folders. There is no scheduled-update mechanism yet.
- The user chose **notify and let me schedule**: show update availability, allow updating now or choosing a scheduled time, and do not silently update on detection. Inspect the existing update path before implementing this; avoid modifying game files while the game is running.

## Verification state

- `npm.cmd run check::type` passed after the favorites synchronization changes.
- `npm.cmd run build::all` and `npm.cmd run check::live` passed before the latest Game Detail presentation edits.
- Re-run relevant checks after implementation; do not claim the latest UI edits have passed until verified.

## Suggested next steps

1. Implement version-based update detection/notification and the user-controlled update-now/scheduling flow, reusing the existing Smart Install and save-preservation safeguards.
2. Verify the Game Detail styling and the focused change with `npm.cmd run check::type` and `npm.cmd run build::all`.
3. Stop and let the user test with `npm.cmd run dev::start`; wait for feedback before starting another feature.

## Local commands (Windows)

Run commands from the repository root. PowerShell may require `npm.cmd`:

```powershell
npm.cmd run dev::start
npm.cmd run check::type
npm.cmd run check::live
npm.cmd run build::all
```
