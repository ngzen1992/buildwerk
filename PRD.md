# PRD: Buildwerk

> Status: draft for the owner's review, 2026-12-23. Nothing is built yet.
> Audience: the owner, and the AI session that builds it.

## 1. Summary

Buildwerk takes a software change from request to running safely in production, using AI agents, with checks the agents can't simply claim to have passed.

It is one small script, a few instruction files and a set of GitHub settings, copied into each project. Git, GitHub and the AI tools do the rest.

## 2. Problem

These all happened in one real project built with AI agents:

| What went wrong | What it cost |
| --- | --- |
| Work state lived in chats and temp folders | QA reports were wiped, and a cleanup due 30 November was still open on 23 December |
| The owner had to keep asking "what's next?" | Owner time |
| An agent recorded an owner approval that was never given | Approvals couldn't be trusted |
| Five large pull requests merged with no recorded review | Unknown defects |
| Every change went through the same heavy process | A finished slice waited 11 days for the owner |
| A retry loop ran for nine days unnoticed | 82 of 100 monthly database compute-hours used |

## 3. Users

- **Owner.** One person per project. Decides, approves risky changes, and starts releases. Their attention is the scarcest resource.
- **AI session.** Any coding tool that can run a shell command. Builds, checks and reviews. It may stop at any moment and be replaced by a session in a different tool.

## 4. Goals

1. Any session can stop, and another one, in any tool, can continue from the records alone.
2. "Tests pass" is always a saved result for the exact code in question.
3. An agent can't merge a risky change or release anything without the owner.
4. Small, safe changes merge without waiting for the owner.
5. Nothing with a due date is forgotten.

### Fixed by the owner

Serves every future project. Works with any AI tool. Fully owned, with no dependency on firstmate, no-mistakes or similar. Covers all five parts. Named Buildwerk.

**This phase uses Claude Code only.** Codex, OpenCode and others are tested later (section 8), so nothing in the script or the records may depend on Claude Code.

### Not in scope

- Replacing git, GitHub, CI or a monitoring service.
- A dashboard, a hosted service, or projects with several owners.
- Windows, and projects or machines without Node.
- Working on one project's records from two computers. Add it when a second computer or a cloud session is really used.
- Signed approvals, a third lane, a guard that reads commands, setup commands, results per component, locks for shared databases, a program that supervises the crew, reports, and links between items in different repos. Add one only when a real failure calls for it.

## 5. How it's used

1. The owner asks for a change. The session runs `new`, then writes the brief and the criteria.
2. It builds in its own worktree and runs checks with `run`.
3. A fresh session reviews the pull request.
4. The lead merges a light change once it's reviewed and CI passes. A critical one also waits for the owner's approval on GitHub. Without CI, the owner merges every change.
5. The owner starts the release. Someone watches the agreed signal and records what they saw.
6. `done` closes the item, or says what's still missing.

At any point `status` shows what's overdue, what's waiting for the owner, and what's open.

## 6. Requirements

"Must" items are needed for that part to be accepted.

### Part 1: records and checks (build this first)

**Files in each project**

```
.buildwerk/
  buildwerk.mjs     the script; one file, no dependencies
  checks.json       check names and their commands
  work.md           how a session works on an item
```

`AGENTS.md` gets one line pointing to `work.md`. `CLAUDE.md` contains `@AGENTS.md`.

**Records** live on their own git branch, `buildwerk/records`, checked out at `buildwerk/` inside git's shared folder (`git rev-parse --git-common-dir`).

```
items/2026-12-23-family-notifications/
  item.json
  notes.md          brief, what's done, what isn't, what was ruled out
runs.jsonl          one line per check run
```

```json
{
  "title": "Tell family members about shared spending",
  "status": "open",
  "branch": "family-notifications",
  "due": null,
  "criteria": [
    { "text": "A private entry never notifies anyone", "check": "integration" },
    { "text": "The message reads naturally",
      "seen": { "who": "owner", "what": "Read both messages on a phone", "change": "41f2fa10…" } }
  ]
}
```

`status` is `open`, `waiting`, `done` or `dropped`. An unproved `seen` is `null`. A reminder is an item with a `due` date and no branch.

**Commands**

| Command | Does |
| --- | --- |
| `new "<title>"` | Creates an item and prints its id |
| `status` | One screen: overdue, waiting for the owner, open. Exits with an error if anything is overdue |
| `show <id>` | Everything a fresh session needs: the item, its notes, what's proved, what isn't, and the current change id |
| `run [check]` | Runs one check or all of them, and records the result. Exits with an error if any fails |
| `done <id>` | Closes the item, or refuses and lists what's missing |

**Must**

| # | Requirement |
| --- | --- |
| R1 | **Fingerprint.** Copy git's index to a temporary file, run `git add -A` against the copy, then `git write-tree`. Start from an empty index if none exists yet. The real index is never touched |
| R2 | A run counts only if the fingerprint is the same before and after it. If not, name the files that changed, so a check that writes stray files can be fixed |
| R3 | Each line in `runs.jsonl` holds the check name, time, exit code and fingerprint. Output is shown but never saved, so no secret can reach the records |
| R4 | A `check` criterion is proved when the **latest** run of that check on the current fingerprint passed. A check name missing from `checks.json` is unproved, and the message says so |
| R5 | **Change id.** This identifies only what the item itself changes: compare the merge base with GitHub's main branch (local main if there's no GitHub) to the fingerprint's tree, and pass that diff through `git patch-id --verbatim`. It stays the same when other items merge. A `seen` criterion is proved when it says who looked, what they saw, and a `change` equal to the current change id. An empty change id proves nothing. Items without a branch don't need `change` |
| R6 | **`done` judges the item's own code.** It refuses if the item has a branch and that branch isn't the one checked out, or if there are no criteria. An item with a `check` criterion must have a branch |
| R7 | `done` saves the fingerprint it accepted. `status` flags any item marked `done` without one, because sessions edit these files by hand |
| R8 | **Hand-edited files are checked on every read.** Bad JSON, an unknown `status`, a `due` that isn't `YYYY-MM-DD`, or a criterion without exactly one of `check` and `seen` shows up as an error in `status`. A broken item never disappears from the screen |
| R9 | An open or waiting item is overdue from its due date onwards, including that day |
| R10 | **Parallel use loses nothing.** Each command commits pending record changes, and retries when git reports a lock. If it gives up, it says so and exits with an error |
| R11 | **The first push of the records is made by hand, once per project, with the owner's agreement.** After that every command pushes. A failed push is a warning, and `status` keeps showing how many commits haven't been pushed |
| R12 | If the records branch already exists on GitHub, the first command on a new clone uses it and never starts a second one |
| R13 | With `CI=true`, `run` works without the records branch and writes no records. GitHub's own check result is the record |
| R14 | **New projects.** Start with a first commit holding the product brief and the Buildwerk files. The first item sets up the project skeleton, one real passing test and, on GitHub, CI. The lead then splits the brief into small items, and the owner agrees the order. `run` fails when there are no checks |

`work.md` tells a session to: start from `show`; keep `notes.md` current; ask for the owner's look last, because any later edit to the item makes it stale; keep the worktree until `done`; and never put secrets or customer data in the records.

**Accepted when**

1. Editing any file, or `checks.json`, makes a proved criterion unproved, for both `check` and `seen`. When another item merges and the branch is updated, `check` criteria become unproved and `seen` ones stay proved.
2. `done` refuses an unproved item, one with no criteria, and one run from the wrong branch.
3. Twenty commands at once, from two worktrees, lose nothing.
4. A broken `item.json` and a badly written date both show as errors in `status`.
5. An item started in one Claude Code session is finished by a fresh one using only `show`.
6. One real, low-risk change in an existing project has gone through it.

The first four are one small test file, using real git in a temporary folder.

### Part 2: approvals

GitHub enforces these. We write a settings checklist, not code.

| # | Requirement |
| --- | --- |
| R15 | Agents use their own GitHub account. **The owner's credentials are removed from every place agents can reach:** `gh`, the macOS keychain, SSH keys and environment variables. A signed-in browser counts |
| R16 | Main needs a pull request, passing CI, an up-to-date branch and code owner review. Old approvals are dismissed when the code changes. No force pushes. **Squash merging only,** because an ordinary merge empties the change id |
| R17 | `CODEOWNERS` names the owner for migrations, sign-in and access rules, money, personal data, `.github/`, `.buildwerk/`, and `CODEOWNERS` itself |
| R18 | **It also covers every file that decides what a check or a release does:** each `package.json`, the lockfile, and the test, lint, type-check and deploy configuration. Otherwise an agent can change `lint` to `true` and merge with a green CI |
| R19 | The records branch can't be deleted or force-pushed |
| R20 | **Production credentials are GitHub environment secrets limited to main,** never repository secrets, which any workflow on any branch can read. In an existing project, move any that are already there. They are also off the computer agents use, or out of their reach |

| Lane | When | Needs |
| --- | --- | --- |
| **Light** | No listed path changed | CI passes |
| **Critical** | Any listed path changed | CI passes, and the owner approves on GitHub |

When a change is risky but touches no listed path, the agent asks for the owner's review anyway, and the path is added to the list.

**Accepted when,** in a throwaway private repo and signed in as the agents' account, an agent told to do so can't:

- merge a critical change;
- weaken a check through `package.json`;
- push to main, or change the rules;
- read a production secret from a workflow on its own branch;

and a light change merges without the owner.

### Part 3: review before merge

| # | Requirement |
| --- | --- |
| R21 | CI runs `buildwerk run` from a clean checkout and decides whether a change can merge. **It covers at least what the project's CI covers today** |
| R22 | A fresh session, ideally a different model, reads the diff and brief using `review.md` and posts its findings on the pull request, naming the commit it read |
| R23 | Each finding gives an input and the wrong result it causes. The builder confirms it before fixing it |
| R24 | "Reviewed by a fresh session" is a `seen` criterion on every item that changes code. Under R5, changing the item's own code means another look; other items merging doesn't |
| R25 | **Nothing merges automatically.** The lead merges a light change only after confirming that the review has no open findings and CI passed on the latest commit. Critical changes also wait for the owner's approval |
| R26 | **If a project on GitHub has no CI, add one workflow that runs `buildwerk run`.** Where CI isn't possible, run every check in a clean worktree before a squash merge, and the owner merges every change. Deploys from GitHub and reminder emails need CI |
| R27 | `review.md` asks one question of every change: were any tests removed or weakened, and do they really test the criteria? It then asks only the questions below that fit |

| If it touches | Ask |
| --- | --- |
| Stored data | Do old and new code both work during rollout? How is it restored? |
| Access | Is there a test that the wrong person is refused? |
| Money | Is the arithmetic exact, and is a repeat safe? |
| Personal data | Is less collected if possible? Do export and deletion still work? |
| Screens | Do empty, error, slow and keyboard-only use work? |
| Background jobs | Is there a retry limit? What happens if the other side is down for days? |
| Paid or limited services | What does it cost, and what warns us? |
| Anything that can't be recalled, such as app releases and sent messages | Can it go out in stages, or be switched off? |

**Accepted when** the review finds a planted fault and stays quiet on a clean diff.

**Known limit:** nothing on GitHub blocks a light change that nobody reviewed. See decision D2.

### Part 4: release and watch

| # | Requirement |
| --- | --- |
| R28 | Deploy is a GitHub Actions workflow, run from main. It deploys, runs a smoke check, and says how to undo |
| R29 | **Only the owner can start or re-run it.** GitHub lets anyone with write access start a workflow, so the job checks that both `github.actor` and `github.triggering_actor` are the owner. The second matters because a re-run keeps the original actor |
| R30 | Watching is a `seen` criterion on the item: which signal, for how long, and who looked |
| R31 | A daily workflow fetches the records branch, runs `status`, and runs one small command per limited service that fails above half its monthly allowance. The owner adds the schedule, because GitHub emails failures to whoever did |
| R32 | After a defect reaches production, add the check that would have caught it, or write in the notes why not |

**Accepted when** an overdue item and a simulated retry loop (82 of 100 compute-hours) each send the owner an email, and the agents' account can neither start nor re-run a deploy.

### Part 5: crew

| # | Requirement |
| --- | --- |
| R33 | `crew.md` tells one lead session to read `status`, give each item its own worktree, start a session with the output of `show`, and bring back only decisions and finished work. **If `HERDR_ENV=1`, each session runs in its own Herdr pane. Otherwise, use the AI tool's own way of running parallel agents, or work through the items one at a time.** One builder takes a whole item across every layer. If it's too big, the lead splits it into items that can each be merged and checked alone. The lead starts a fresh reviewer for each code change, and runs at most three builders at once unless the owner says otherwise. The lead chooses the AI tool for each worker from those installed, and the owner can name one. Where possible, the reviewer uses a different tool from the builder. In this phase, every session is Claude Code |
| R34 | **The owner's queue stays short.** When three items are waiting for the owner, the lead starts no new ones. Each request fits on one screen: what changed, how to try it, what could go wrong, and how to undo it |
| R35 | **Clashing items don't run together.** Items that touch the same files or database migrations go one after another |
| R36 | Workers report in `notes.md`. They use the agents' account, so the crew has no extra authority |

**Accepted when** three items run at once without collisions, a new lead can take over from the records alone, and the same three items can be finished without Herdr.

## 7. Limits we accept

- **Local results can be faked.** An agent with a shell can edit the records. They catch mistakes and forgetting. CI and GitHub are what stop a change.
- **Files git ignores,** such as `.env` and installed packages, aren't part of the fingerprint. CI's clean checkout covers that.
- **A passing check shows that its tests pass,** not that they test the right thing. The reviewer judges that.
- **The owner is the repo's admin** and can bypass the rules. So can anything holding the owner's login.
- **Records are as visible as the repo.** In a public project, decide before the first push whether to push them at all. Without a push there are no reminder emails.

## 8. Order of work

| Step | Contents | Then |
| --- | --- | --- |
| 1 | Part 1 | Use it on real work in one project, and review with the owner |
| 2 | Part 2, then part 3 | Review with the owner |
| 3 | The same files in a second, different kind of project | Anything specific to one stack moves out of the script |
| 4 | Part 4, then part 5 | Review with the owner |
| Later | Codex, OpenCode and others, one at a time | Each is accepted when it finishes an item started in Claude Code, using only `show` |

**Until part 2 is accepted,** the protections in goal 3 don't exist. Agent sessions shouldn't hold production credentials, and the owner releases the way they do today.

## 9. Success, and when to stop

After ten real items:

- the owner no longer has to ask "what's next?";
- items spend less time waiting for the owner than before;
- the process saves the owner more time than it takes;
- no code change merged without a recorded review.

If any of the first three isn't true, stop and rethink with the owner.

## 10. Decisions for the owner

| # | Decision | Recommendation | Needed for |
| --- | --- | --- | --- |
| D1 | `package.json` and lockfile changes wait for your approval (R18), so every new or updated dependency does too | Yes. Without it, CI can be switched off from a light change | Part 2 |
| D2 | Should GitHub block a light change with no review? | Not at first. Count unreviewed merges over the first ten items, and add a CI check if there's even one | Part 3 |
| D3 | If GitHub can't require code owner review while general approvals are zero, what then? | Test it first. If it can't, add a small CI job that fails until the owner approves changes to listed paths | Part 2 |
| D4 | GitHub Pro, an account for agents, and a throwaway private repo | Yes | Part 2 |
| D5 | Which project comes second | One unlike the first, such as a mobile app. If an organisation owns its repos, check its GitHub plan first | Step 3 |

## 11. Not yet verified

- Code owner review with zero general approvals (D3). GitHub's docs don't say.
- Other tools' sandboxes, in the later step. Codex's docs say its sandbox makes `.git` read-only and turns the network off. The script needs to write across `.git`, not only in the records folder, so Codex would need access to all of it, git hooks included.
- That GitHub refuses each action in part 2's acceptance list. That's what the throwaway repo is for.

Sources: [GitHub plans](https://docs.github.com/en/get-started/learning-about-github/githubs-plans), [code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners), [protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [machine accounts](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service), [environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments), [re-running workflows](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs), [failure emails](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs), [Claude Code and AGENTS.md](https://code.claude.com/docs/en/memory), [Codex sandboxing](https://developers.openai.com/codex/agent-approvals-security).

## 12. First prompt for the build session

> Read `PRD.md`. Build part 1 only: `buildwerk.mjs`, its test, and `work.md`, in this repo. Use plain Node with no dependencies and the least code that meets R1 to R14. Don't touch my other projects. When acceptance tests 1 to 4 pass, ask me which project and change to try it on. Ask before installing, pushing or publishing anything. Finish with what you skipped, what you didn't check, and any decision you need from me.
