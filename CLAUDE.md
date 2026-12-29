# recbot

* Always use the `recbot-change` skill whenever ren asks for any change in this repo, however small, and whenever ren asks to deploy, run or restart the bot. Invoke it before editing anything.
* Never run the bot inside a Claude session, including in the background. Only the skill's `deploy.sh` starts it, in a separate terminal window.
* Never edit files in the main checkout or push to `main`. Changes go through a worktree, a branch and a PR that ren merges.
