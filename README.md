# Buildwerk

Buildwerk keeps track of software work done by AI agents, and makes "the tests pass" a saved result for the exact code in question instead of a claim.

It's one script with no dependencies, copied into your project. Records live in your own git repo, so any session can stop and another can pick up where it left off.

**Status:** not released yet; the first release will be `v0.1.0`. Any AI tool that can run a shell command should be able to use it, but only Claude Code has been tried so far.

## How it works

```mermaid
flowchart TD
    ask["You ask for a change"] --> item["AI writes down the goal,<br/>and how to tell it's finished"]
    item --> build["AI builds it,<br/>and runs the checks"]
    build --> review["A fresh AI session reviews it"]
    review -->|problems found| build
    review -->|no problems| merge["You approve the merge"]
    merge --> release["You release it"]
    release --> done["The item closes,<br/>once everything is proved"]
    classDef you stroke-width:4px
    class ask,merge,release you
```

The thick boxes are your steps. Every step is saved in your git repo, so another session can carry on from any point.

With the [GitHub](github.md) or [GitLab](gitlab.md) settings in place, small, safe changes can merge without waiting for you. On GitLab, that needs a paid plan.

## What you need

- [Node](https://nodejs.org) 22 or newer
- [Git](https://git-scm.com) 2.39 or newer
- Windows, macOS or Linux. Windows doesn't need WSL

Your project can be in any language.

## Set up

### Ask your AI tool

Open your project in it and paste:

```text
Set up Buildwerk in this project, following "By hand" in the README at
https://github.com/ngzen1992/buildwerk. Use the newest release, or main if
there isn't one. Take the checks from what this project already runs, in its
scripts and CI, and run them. Keep everything already in AGENTS.md and
CLAUDE.md. Show me every change before you commit, and don't push anything.
```

### By hand

1. If the folder isn't a git repo yet, run `git init`.
2. Copy `buildwerk.mjs`, `work.md`, `review.md` and `crew.md` into a folder called `.buildwerk` in your project.
3. Create `.buildwerk/checks.json` with a name and command for each check. A brand-new project can start with `{}`:

   ```json
   {
     "lint": "npm run lint",
     "unit": "npm test"
   }
   ```

4. If the project's formatter or linter scans every file, add `.buildwerk/` to its ignore list, such as `.prettierignore` or `ignores` in the ESLint config. These files have their own style, which may fail yours.
5. Add this line to `AGENTS.md`, creating the file if needed:

   ```text
   Before starting or continuing any work, read .buildwerk/work.md.
   ```

6. For Claude Code, add a line saying `@AGENTS.md` to `CLAUDE.md`, creating the file if needed.
7. Run `node .buildwerk/buildwerk.mjs run`. It should end with "All passed". With `{}` it says there are no checks, which is right until the project has a test.
8. Commit the new files.

**Check commands use your system's own shell,** which is `cmd.exe` on Windows. If people use the project on several systems, choose commands that work on all of them: `npm test` does, but `CI=1 npm test` fails on Windows.

**A check mustn't leave new or changed files behind,** unless git ignores them. If it does, the result doesn't count and Buildwerk names the files.

## Daily use

Ask your AI tool for a change as usual. It creates an item, writes down how you'll know it's finished, and works through it. You'll mostly use one command yourself:

```
node .buildwerk/buildwerk.mjs status
```

It shows what's overdue, what's waiting for you and what's open. To continue an item in a fresh session, say "continue" and give its id.

An item closes only when every criterion is proved on the current code, either by a check that passed or by someone who looked. [work.md](work.md) has the details.

Every change to code is also reviewed by a fresh session that didn't build it, using [review.md](review.md).

To have several items worked on at once, ask for it: "Read .buildwerk/crew.md and lead the open items." That session starts the others, and brings you only decisions and finished work. [crew.md](crew.md) has the rules.

**These results can be faked** by anyone who can edit the files. They catch mistakes and forgetting. CI is what confirms them.

## Run the checks in CI

CI runs the same checks from a clean copy of the code, so a result there can't come from someone's edited files. If your project already has CI, add `node .buildwerk/buildwerk.mjs run` to it and remove only the steps it repeats. **It must cover at least what your CI covers today.**

**On GitLab,** follow [gitlab.md](gitlab.md) instead of the rest of this section.

If it has none, and it's on GitHub, create `.github/workflows/checks.yml`:

```yaml
name: Checks
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  checks:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm ci # whatever installs your project
      - run: node .buildwerk/buildwerk.mjs run
```

[github.md](github.md) then lists the settings that make passing CI required, and keep risky changes waiting for your approval.

[release.md](release.md) adds a release that only you can start, and a daily check that emails you when something is overdue.

## Update

Replace `buildwerk.mjs`, `work.md`, `review.md` and `crew.md` in `.buildwerk` with the new versions. Leave `checks.json` alone; it's yours. The version is at the top of `buildwerk.mjs`.

## What it may touch

- **Your project files:** only what you add during setup. The script never edits them, though your check commands might.
- **Your git repo:** a branch called `buildwerk/records`, checked out in `.git/buildwerk`. It shows up in `git worktree list`. Your staged changes, commits and other branches are left alone.
- **Your remote** (`origin`, or the first one listed if there's no `origin`): nothing is pushed until you push the records once yourself with `git push -u origin buildwerk/records`. After that, every command pushes new records, and only that branch. Buildwerk also checks the remote for existing records the first time it runs in a clone, so that needs a connection.
- **Git hooks and commit signing** are skipped for the records, since they're meant for your code.

**The records are as visible as your repo.** If it's public, decide before that first push whether they should be. Check output is never saved, but item titles, notes and criteria are.

With `CI=true`, which GitHub Actions and GitLab set, `run` saves no records and doesn't create the branch.

## Limits

- Files that git ignores, such as `.env`, aren't part of the check. Neither are uncommitted changes inside a submodule.
- Working on the same project's records from two computers isn't supported yet.

## Releases

Releases are numbered, starting at `v0.1.0`, and the owner approves each one.

## Licence

[MIT](LICENSE)
