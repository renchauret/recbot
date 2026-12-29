---
name: recbot-change
description: Required for every change in the recbot repo, however small. Use whenever ren asks to add, change, fix, refactor, remove or update anything here (code, tests, docs, config or dependencies), including over Remote Control from a phone, and for "deploy recbot", "restart recbot", "run the bot" or "I merged it". Makes the change on a new branch, opens a GitHub PR, waits for ren to merge it, then pulls main and restarts the bot in its own terminal window. Not for questions that change nothing.
---

# Change and deploy recbot

ren is often on a phone. Keep messages short and always include the PR link.

## Rules

- Never run the bot inside a Claude session: no `npm start`, no `node index.ts`, not in the background either. `deploy.sh` is the only way to start it. It opens a separate terminal window.
- Never merge the PR, enable auto-merge or push to `main`. ren's merge is the approval to restart the live bot, so no second confirmation is needed after it.
- Keep the main checkout on `main` with no edits. The live bot runs from it.

If ren only wants a deploy or restart, skip to **Deploy**.

## 1. Make the change

From the main checkout, pick a short kebab-case branch name and create a worktree:

```sh
git fetch origin
git worktree add -b <branch> .claude/worktrees/<branch> origin/main
```

Work only in that worktree. Run `npm ci` there, make the change, and write tests for it. Then run `npm test` and `npm run typecheck`, and fix any failure before continuing. If `npm` is not found, add `~/.n/bin` to `PATH`.

The worktree has no `.env`. Do not copy it in: tests do not need it, and the bot must not run from there.

## 2. Open the PR

Commit, push the branch and run `gh pr create --base main`. It is not a draft, because ren owns the repo. Send ren the link with a one or two sentence summary. Mention anything ren must do by hand, such as adding a variable to `.env` or running `npm run deploy-commands` for a new or changed slash command.

## 3. Wait for the merge

From the main checkout, run this with the Bash tool's `run_in_background`, then end the turn:

```sh
.claude/skills/recbot-change/scripts/wait-for-merge.sh <pr-number>
```

It checks GitHub without using Claude and exits only when something happened. Do not poll the PR yourself or schedule wakeups. When it exits:

| Exit | Meaning | Do |
|------|---------|----|
| 0 | Merged | Deploy |
| 2 | Closed without merging | Do not deploy. Tell ren and ask whether to delete the branch and worktree |
| 3 | GitHub kept failing | Tell ren the error, and that "deploy recbot" works after merging |

If ren asks for changes, push them to the same branch. The watcher keeps running.

If ren says it is merged and no watcher is running, confirm with `gh pr view <pr-number> --json state`, then deploy.

## 4. Deploy

From the main checkout:

```sh
.claude/skills/recbot-change/scripts/deploy.sh
```

Allow a 10 minute timeout. The script pulls `main`, installs dependencies if the lockfile changed, runs the typecheck and tests, stops the old bot, starts the new one in its own window and waits for it to log in to Discord.

- `DEPLOYED`: tell ren which commit is live. Then remove the worktree with `git worktree remove .claude/worktrees/<branch>` and delete the local branch with `git branch -D <branch>`. Only do this for the merged PR's branch.
- `DEPLOY FAILED`: tell ren the reason and whether the bot is still up. Do not start the bot another way, discard uncommitted changes in the main checkout, or fix `main` directly. A fix goes through a new PR.

The bot's output is in `~/.local/state/recbot/recbot.log`, and the previous run's is in `recbot.previous.log` beside it.
