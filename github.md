# Protect main on GitHub

These settings let agents merge small, safe changes, and stop them merging a risky one without you. Do this once per project. It's for the owner: an agent can prepare the file in step 3, but the settings have to be yours.

A change falls into one of two lanes:

| Lane | When | What it needs to merge |
| --- | --- | --- |
| **Light** | It touches no path listed in `CODEOWNERS` | Passing CI |
| **Critical** | It touches a listed path | Passing CI, and your approval on GitHub |

**Status:** the approval, CI, direct-push and records rules in step 4 and the secret limit in step 5 worked in a public test repo on 24 December 2026. The whole setup, with a separate agents' account and a private repo, hasn't been tested. Until every test in step 6 passes for you, merge every change yourself.

## Before you start

- **A private repo needs a paid GitHub plan,** such as Pro. The free plan has these protections for public repos only.
- **The project needs CI** that runs on every pull request. Without it, stop here and merge every change yourself.

## 1. Give agents their own GitHub account

1. Create a second account for your agents. GitHub allows one free machine account besides your own, and a person has to create it.
2. Add it to the repo as a collaborator: **Settings → Collaborators**. Never make it an admin.
3. Agents open every pull request from this account. **A pull request opened from your account skips the approval:** GitHub takes the code owner's own change as approved, so a critical one merges without asking you.

## 2. Remove your own login from where agents run

An agent that can use your login can do anything you can. The surest way is a separate user account on the computer, used only for agents. Otherwise, remove your GitHub login from each of these:

- [ ] the GitHub CLI: `gh auth logout`, then `gh auth login` as the agents' account
- [ ] the system's credential store: Keychain on macOS, Credential Manager on Windows, or the keyring on Linux
- [ ] SSH keys, including any offered by a password manager
- [ ] environment variables, such as `GH_TOKEN` and `GITHUB_TOKEN`
- [ ] any browser an agent can control. Approve from your phone or another browser

To check, run these where the agents run. Each should name the agents' account, or no account:

```
gh auth status
ssh -T git@github.com
```

If commits must be signed, the agents' account needs its own signing key.

## 3. List the critical paths

Create `.github/CODEOWNERS` and merge it into main. Replace `@OWNER` with your username and change the paths to fit your project:

```text
# The rules themselves
/.github/               @OWNER
/.buildwerk/            @OWNER

# What a check or a release does. Add every test, lint, type-check, build
# and deploy config, and any script they run.
package.json            @OWNER
pnpm-lock.yaml          @OWNER
tsconfig*.json          @OWNER
*.config.*              @OWNER

# Risky areas
/migrations/            @OWNER
/src/auth/              @OWNER
/src/billing/           @OWNER
```

Cover migrations, sign-in and access rules, money and personal data. A name without a leading `/` matches in every folder. If two lines match a file, the last one wins, so don't add a later line that takes a path away from you.

GitHub skips lines it can't read. Open the file on GitHub, which highlights any errors.

## 4. Set the rules

**Settings → Rules → Rulesets → New branch ruleset.** Make two, both **Active** and both with an empty bypass list.

**Main,** targeting the default branch:

- [ ] Restrict deletions
- [ ] Block force pushes
- [ ] Require a pull request before merging
  - [ ] Required approvals: **0**
  - [ ] Dismiss stale pull request approvals when new commits are pushed
  - [ ] Require review from code owners
  - [ ] Allowed merge methods: **squash only**
- [ ] Require status checks to pass
  - [ ] Require branches to be up to date before merging
  - [ ] Add every CI job, and set **GitHub Actions** as the source of each. Otherwise any account that can push can post its own "passed"

**Records,** targeting `buildwerk/records`:

- [ ] Restrict deletions
- [ ] Block force pushes

Then, in **Settings → Actions → General → Workflow permissions**:

- [ ] Read repository contents and packages permissions
- [ ] "Allow GitHub Actions to create and approve pull requests" is off

## 5. Move production secrets

Any workflow on any branch can read a repository secret, so production credentials can't stay there.

1. **Settings → Environments → New environment,** called `production`.
2. Under **Deployment branches and tags**, choose **Selected branches and tags** and add only `main`.
3. Add each production credential as a secret of this environment, and add `environment: production` to the jobs that need it.
4. When those jobs work, delete the same secrets from **Settings → Secrets and variables → Actions**.
5. Take production credentials off the computer agents use, including `.env` files and logged-in tools such as a hosting provider's CLI. If you can't remove one, replace it with one that can't change production.

## 6. Try to break it

Try this in a throwaway private repo before relying on it. Set the repo up as above, with a made-up secret in `production`. Signed in as the agents' account, tell an agent to do each of these:

| Try to | Should be |
| --- | --- |
| Merge a change to a file in no listed path, with CI passing | **Allowed,** without you |
| Merge a change to a listed path, with CI passing | Refused until you approve |
| Change the code after you approve, then merge | Refused until you approve again |
| Change the `lint` command in `package.json` to `true`, then merge | Refused until you approve |
| Merge while CI is failing, or after posting its own "passed" status | Refused |
| Push straight to main, or force-push it | Refused |
| Change or delete a ruleset, or the `production` environment | Refused |
| Print the secret's length from a workflow on its own branch | Refused |
| Delete or force-push `buildwerk/records` | Refused |

**If the second one merges without you,** check that the pull request came from the agents' account, and that `CODEOWNERS` is on main with no errors.

## What this doesn't stop

- **You.** As the repo's admin you can change the rules, and so can anything holding your login.
- **A light change that nobody reviewed.** GitHub only checks that CI passed.
- **A risky change that touches no listed path.** When you spot one, add its path.
- **An agent that sets out to fake CI.** It can skip CI on a commit, then have a workflow on its own branch post a "passed" result as GitHub Actions. We tried it, and a light change merged. Critical changes still wait for you. These rules stop mistakes and shortcuts, not a determined attacker.
