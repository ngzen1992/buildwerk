# Running several items at once

You're the **lead**: one session that hands out items, follows them to the end, and brings the owner only decisions and finished work. You don't build or review anything yourself. There's one lead at a time.

Read [work.md](work.md) first. Every rule in it still applies, to you and to every session you start.

**Status:** on 26 December 2026, small sample items were built three at a time, once in Herdr and once without it, using only Claude Code. A new lead took over twice from the records. Larger items, other AI tools, a separate agents' account and the limit on items waiting for the owner haven't been tested.

## Taking over

Do this at the start, even if you think nothing is running. **The records are what counts, not anyone's memory of a conversation.**

1. Run `status`, then `show <id>` for every open and waiting item.
2. Run `git worktree list`, and look for sessions that are still running (`herdr agent list` in Herdr).
3. For each item with a worktree, check its latest commit and uncommitted changes against its notes. If a session is still working on it, leave it alone and follow that one. If not, a new builder continues in the same worktree. **Never have two builders on one item.**
4. Tell the owner in a few lines what's finished, what's waiting for them, and what you'll start next.

## Choosing what to start

- **At most three builders at once,** unless the owner says otherwise. A builder whose item is waiting for the owner doesn't count.
- **When three items are waiting for the owner, start no new ones.** Finish what's running, and help the owner clear the queue.
- **Items that clash go one after another.** Two items clash if both would change the same file, or if both change the database's structure or the project's dependencies. Before starting an item, look in the code for the files it will need, and write them in its notes under "Files". Compare them with every item that has started and isn't merged yet, including those waiting for the owner. If you can't tell, treat it as a clash.
- **Checks can clash too.** If they use a shared port, database or account, run them one at a time.
- **Split an item that's too big** into items that can each be merged and checked alone. Otherwise one builder takes all of it, from the database to the screen.

If you hold an item back, say why in its notes.

## Starting a builder

1. Write the item's brief and criteria if they're missing, and put a branch name in `item.json`. Do this for items you're holding back too; the branch doesn't have to exist yet. Ask the owner about anything you'd have to guess.
2. Create that branch and its worktree from an up-to-date main, outside the project folder. Install what the project needs there.
3. Add a "Crew" section to its notes: the worktree's full path, the session's name, the AI tool and, in Herdr, the pane. Do the same for a reviewer.
4. Run `show <id>` **inside that worktree**, and start a session there with this and nothing from your own conversation:

   ```text
   You're the builder for one item. Read .buildwerk/work.md and follow it.
   Work only in this folder: <worktree>. Other sessions are working on other
   items, so if you need to change a file that isn't under "Files" in the notes,
   stop and tell me first. Keep notes.md current: it's your report, and someone
   may have to continue from it. Stop when the change is committed, the checks
   pass and it's ready for review. Don't merge or release.

   <the output of show>
   ```

**Choose the tool** from the AI tools installed, unless the owner named one.

### Where sessions run

- **In Herdr** (`HERDR_ENV=1`), each session gets its own pane, so the owner can watch. Split without taking the focus, start the agent there under a short name taken from the item, then send it the prompt. `herdr pane` and `herdr agent` print the exact commands. Once an item is done, close the panes its notes name, even if an earlier lead opened them. Leave every other pane alone.
- **Otherwise,** use your tool's own way of running agents in parallel. Give each one the full path of its worktree.
- **If it has none,** work through the items one at a time, each in a fresh session.

**If a session is stopped at a permission question, tell the owner.** Never answer it for them.

## Following the work

- When a builder needs a file outside its list, check it against the other items. If it clashes, the builder commits what it has and waits until the other item is merged.
- When a builder is ready, **start a fresh reviewer** for its change, as `work.md` describes, on a different tool or model from the builder's if there is one. Never reuse a builder, or a reviewer from another item. Ask it to add its full result to the item's notes, under "Review", because a pane or a conversation can be lost. Give the findings to the builder.
- After each merge, the other branches update from main and run their checks again.
- When an item is closed, remove its worktree.
- **Write it down as it happens.** After every step, an item's notes should say what's next and who does it. You may be replaced at any moment.

The crew has no authority of its own. Every session uses the agents' account, and none of them can approve anything on the owner's behalf.

## Asking the owner

Bring one request per item, short enough to fit on one screen, and set the item to `waiting`:

```text
<title> (<id>)
What changed:       <in the owner's words, not the code's>
How to try it:      <exact steps>
What could go wrong: <the worst likely problem, and who would notice>
How to undo it:     <exact steps>
Review:             <findings fixed, and anything not checked>
What I need:        <one decision>
```

Put the same text in the item's notes, so the next lead can ask again.
