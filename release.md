# Release and watch

Two workflows for a project on GitHub: one that only the owner can start, which releases it, and one that emails the owner when something is overdue or a service is running up its limit.

**Status:** both workflows worked in a public test repo on 26 December 2026, with a pretend release and GitHub's own bot standing in for the agents' account. The daily check was started by hand, and its failure email arrived. The schedule itself didn't start a run within an hour, so it isn't proven. Also not tested: a separate agents' account, a private repo, and a real release. Set up [github.md](github.md) first. Without its rules, an agent can change these workflows, or read the credentials they use.

## 1. Release

Create `.github/workflows/deploy.yml`, and replace the lines marked `CHANGE`:

```yaml
name: Deploy
on:
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: deploy # one at a time; a second one waits
jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment: production
    steps:
      - name: Only the owner, only from main
        env:
          OWNER: ${{ github.repository_owner }} # CHANGE to a username if an organisation owns the repo
        run: |
          # A re-run keeps the first actor, so check who started this one too.
          if [ "$GITHUB_ACTOR" != "$OWNER" ] || [ "$GITHUB_TRIGGERING_ACTOR" != "$OWNER" ] || [ "$GITHUB_REF" != refs/heads/main ]; then
            echo "Refused: only $OWNER can release, and only from main."
            exit 1
          fi
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm ci # CHANGE to whatever installs your project
      - name: Deploy
        id: deploy
        run: npm run deploy # CHANGE
        env:
          DEPLOY_TOKEN: ${{ secrets.DEPLOY_TOKEN }} # CHANGE
      - name: Smoke check
        run: curl --fail --silent --show-error --output /dev/null --max-time 10 --retry 5 --retry-all-errors https://example.com/health # CHANGE
      - name: How to undo
        if: ${{ !cancelled() && steps.deploy.outcome != 'skipped' }}
        run: |
          {
            echo "Commit: $GITHUB_SHA"
            echo "To undo: CHANGE to the command or steps that bring back the previous version."
            echo "Undoing the code doesn't undo a database migration."
          } >> "$GITHUB_STEP_SUMMARY"
```

- **To release,** the owner opens **Actions → Deploy → Run workflow**.
- **Keep the credentials in the `production` environment,** limited to main, as github.md describes. The check at the top stops the wrong person. The environment stops a changed copy of this file on another branch.
- **A smoke check should be able to fail.** If a page can answer while the old version is still running, check something only the new one has, such as its commit id.
- **If the project has database migrations,** say in this file when they run and how to restore the data.

## 2. Watch every day

Create `.github/workflows/daily.yml`:

```yaml
name: Daily check
on:
  schedule:
    - cron: '17 1 * * *' # CHANGE to suit your morning; times are in UTC
  workflow_dispatch:
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    env:
      TZ: Etc/UTC # CHANGE to yours, such as Asia/Singapore, so due dates start on your day
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - name: Overdue items
        run: |
          # Without this, records that were never pushed would look like "nothing is open".
          git fetch -q origin buildwerk/records
          node .buildwerk/buildwerk.mjs status
```

- **It needs the records on GitHub.** `status` shows the command for the first push, if they aren't there yet.
- **The owner has to commit the `schedule` lines,** from their own account. GitHub emails scheduled failures to whoever last changed them.
- **Turn the emails on:** in your GitHub notification settings, under **Actions**, choose email for failed workflows. Then make it fail once, to see that the email arrives.
- **It fails every day until the item is dealt with.** Finish it, drop it, or move its date.

### Limited services

For each service with a monthly allowance, add a step that fails once **half** of it is used, so there's time to act:

```yaml
      - name: Database hours
        if: ${{ !cancelled() }} # run even if the step above failed
        run: node scripts/check-database-hours.mjs
        env:
          USAGE_TOKEN: ${{ secrets.USAGE_TOKEN }}
```

Use a key that can only read usage. The script asks the service how much is used, then:

```js
const allowance = 100
const used = await readUsage() // the service's own API
console.log(`${used} of ${allowance} hours used this month`)
// Written this way round so that a missing number fails too.
if (!(used <= allowance / 2)) process.exit(1)
```

## 3. Check that it works

| Try to | Should be |
| --- | --- |
| Start a deploy as the agents' account | Refused at the first step |
| Re-run the owner's deploy as the agents' account | Refused at the first step |
| Start a deploy from another branch | Refused |
| Run the daily check with an overdue item | It fails, and the owner gets an email |
| Set a service's usage to 82 of 100 | It fails, and the owner gets an email |

## What this doesn't catch

- **The daily check not running.** GitHub can start scheduled runs hours late, or drop them, and in a public repo it turns them off after 60 days without activity. Look at the **Actions** tab now and then. No email doesn't prove that all is well.
- **Something breaking between checks.** Once a day is for limits and dates. Use a monitoring service for outages.
