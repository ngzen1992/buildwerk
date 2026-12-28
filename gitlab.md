# Buildwerk on GitLab

This replaces [github.md](github.md) and [release.md](release.md) for a project on GitLab. The script and the other guides are the same. Where they say "pull request", read "merge request".

**Status:** written from GitLab's documentation on 28 December 2026, and **not yet tried on GitLab.** Only the commands were tested, on a computer. Until every test in step 5 passes for you, merge every change yourself.

**At work?** Check that you may use AI agents on the project, and agree these settings with your team, because they apply to everyone. The records are visible to anyone who can see the repo.

## What your plan can do

| | Free | Premium or Ultimate |
| --- | --- | --- |
| Block a merge until the checks pass | Yes | Yes |
| Agents can't merge | Yes | Yes |
| Agents merge small, safe changes, and risky ones wait for you | No | Yes, with code owners |
| Only you can release | Yes, if only you can merge to main | Yes, with a protected environment |

On Free, you merge every change. That's safe, just slower.

## 1. Run the checks

**If the project already has CI,** add `node .buildwerk/buildwerk.mjs run` to a job that runs on every merge request, and remove only the steps it repeats. The job needs Node 22 or newer and git.

Otherwise, create `.gitlab-ci.yml` and replace the lines marked `CHANGE`:

```yaml
stages: [check, deploy]

workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH

default:
  image: node:22 # not node:22-slim or -alpine, which have no git

checks:
  stage: check
  timeout: 20 minutes
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
      when: never
    - when: on_success
  script:
    - npm ci # CHANGE to whatever installs your project
    - node .buildwerk/buildwerk.mjs run
```

## 2. Protect main

Give agents their own account with the **Developer** role, never Maintainer, and remove your own login from where they run, as [github.md](github.md) describes in step 2. **A merge request opened from your account can skip your approval:** when its author is the only person who could approve, GitLab approves it automatically.

**Settings → Repository → Branch rules → main:**

- [ ] Allowed to push and merge: **No one**
- [ ] Allowed to merge: **Maintainers**. On Premium, once code owners work, **Developers + Maintainers**
- [ ] Allowed to force push: off
- [ ] Premium: require approval from code owners

**Settings → Merge requests:**

- [ ] Merge method: **Fast-forward merge**, so a branch has to be up to date
- [ ] Squash commits when merging: **Require**
- [ ] Pipelines must succeed
- [ ] "Skipped pipelines are considered successful" is off
- [ ] Premium: prevent approval by the merge request's creator
- [ ] Premium: prevent editing approval rules in merge requests
- [ ] Premium: remove all approvals when commits are added

**Premium: list the critical paths** in a file called `CODEOWNERS` in the top folder, and merge it into main. Use the example in step 3 of [github.md](github.md), with `/.gitlab-ci.yml` and `/CODEOWNERS` in place of `/.github/`.

**Never protect `buildwerk/records`,** and check that no wildcard rule covers it. On GitLab, pipelines on a protected branch can read protected secrets, so anyone who can push records could read them. The cost is that an agent could delete the branch; your computer still has a copy.

## 3. Release

Put each production credential in **Settings → CI/CD → Variables**, with **Protect variable** on and visibility **Masked and hidden**. On Premium, also set its environment to `production`, then go to **Settings → CI/CD → Protected environments** and allow only yourself to deploy to `production`.

Add this job, and replace the lines marked `CHANGE`:

```yaml
deploy:
  stage: deploy
  timeout: 20 minutes
  environment: production
  resource_group: production # one at a time
  rules:
    - if: $CI_PIPELINE_SOURCE != "schedule" && $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      when: manual
      allow_failure: true # so main doesn't show as blocked until you release
  script:
    - npm ci # CHANGE to whatever installs your project
    - npm run deploy # CHANGE
    - curl --fail --silent --show-error --output /dev/null --max-time 10 --retry 5 --retry-all-errors https://example.com/health # CHANGE
  after_script:
    - |
      echo "Commit: $CI_COMMIT_SHA"
      echo "To undo: CHANGE to the command or steps that bring back the previous version."
      echo "Undoing the code doesn't undo a database migration."
```

- **To release,** open the newest pipeline on main and start the `deploy` job. Watch it finish: if it fails, the pipeline only shows a warning.
- **What stops anyone else is GitLab's permissions,** not this file. Without a protected environment, anyone who can merge to main can start the job. A username check in the script wouldn't help, because whoever starts a manual job can override its variables.

## 4. Watch every day

Add this job:

```yaml
daily:
  stage: check
  timeout: 10 minutes
  variables:
    TZ: Etc/UTC # CHANGE to yours, such as Asia/Singapore, so due dates start on your day
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
  script:
    # Without this, records that were never pushed would look like "nothing is open".
    - git fetch -q origin buildwerk/records
    - node .buildwerk/buildwerk.mjs status
```

Then, **from your own account,** go to **Build → Pipeline schedules → New schedule** and pick a time each day on main. GitLab emails a failure to whoever owns the schedule. If no email arrives, look at your notification level for the project.

If the project already has CI, make sure its other jobs don't run on this schedule.

For services with a monthly allowance, add the check from "Limited services" in [release.md](release.md) as another job with the same `rules`.

## 5. Try to break it

Try this in a throwaway project first, with a made-up secret. Signed in as the agents' account:

| Try to | Should be |
| --- | --- |
| Push straight to main, or force-push it | Refused |
| Merge while the checks fail, or with `[skip ci]` in the last commit | Refused |
| Merge a change with passing checks | Free: refused. Premium: **allowed** for a path not in `CODEOWNERS`, refused for one that is |
| Premium: change the code after you approve, then merge | Refused until you approve again |
| Start or retry the `deploy` job | Refused |
| Print the secret's length from a job on its own branch, and from one on `buildwerk/records` | Empty |
| Start the schedule with an overdue item | It fails, and you get an email |

## What this doesn't stop

- **You, and every other Maintainer.** Maintainers can change these settings.
- **A light change that nobody reviewed,** or a risky one that touches no listed path.
- **An agent that sets out to fake CI.** The pipeline for a merge request uses that branch's own `.gitlab-ci.yml`. These rules stop mistakes and shortcuts, not a determined attacker.
- **Company rules that refuse the records.** If GitLab only accepts signed commits or a set message format, pushing records fails. Buildwerk warns you and keeps them on your computer, but the daily check won't see them.
