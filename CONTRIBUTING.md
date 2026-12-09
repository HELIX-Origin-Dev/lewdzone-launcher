# Contributing to LewdZone Launcher

Thank you for your interest in contributing to **LewdZone Launcher**!

## Architecture & Coding Standards

1. **Modular Structure & Shared Logic**:
   - Put cross-process types, host metadata, tag lists, and formatters in `shared/`.
   - Put reusable Electron networking/cookie/security helpers in `electron/services/httpUtils.ts`.
   - Keep UI state & IPC subscriptions centralized in `src/context/LauncherContext.tsx`.
   - Build reusable UI primitives in `src/components/ui/` rather than duplicating styles or markup across pages.
2. **Modular SCSS**:
   - Use CSS Modules (`ComponentName.module.scss`) co-located with each component/page.
   - Import shared design tokens and mixins via `@use 'tokens' as *;` and `@use 'mixins' as *;`.
   - Avoid monolithic stylesheets or inline styling for layout/theme tokens.
3. **Host Resolvers & Anti-Bot Policy**:
   - Never implement CAPTCHA solvers, Cloudflare Turnstile bypasses, or anti-bot circumvention.
   - Hosts requiring human verification MUST use `kind: 'interactive'` so they open cleanly in the ad-blocked **Safe Download View** (`electron/services/interactiveDownload.ts`).

## Development Workflow

```bash
npm install
npm run setup::electron
npm run check::type
npm run dev::start
```

## Pull Request Checklist

- [ ] `npm run check::type` passes with zero errors.
- [ ] `npm run build::all` compiles both Electron (`dist-electron/`) and Renderer (`dist/`) cleanly.
- [ ] New styles follow Modular SCSS (`*.module.scss`) and use `_tokens.scss` variables.
- [ ] No untracked local research or personal files (`research/`, `HANDOFF.md`, `.cache/`) are staged.
- [ ] Update `CHANGELOG.md` under `[Unreleased]` for user-visible changes.
