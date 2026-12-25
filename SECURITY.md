# Security

GhostShot runs on robots and does not use the network. A wrong answer from it can still make a robot shoot badly, so we want to hear about real problems.

## Report a problem privately

Use GitHub's private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. That starts a private conversation with the maintainer. Please do not open a public issue for it.

Give what you can: the version or commit, the numbers that went in, what came back, and what you think the risk is. A short report is fine.

## What counts

- An input that makes `GhostShot.lead` or `GhostShot.adjust` throw, hang, allocate in the loop, or return a finite but wildly wrong position with `valid == true`.
- Anything in the build files, workflows or scripts that could run unwanted code on someone's machine.

## What to expect

- The maintainer is one person and a volunteer, so a reply can take a while.
- If the report is real, we will fix it, say so in the release notes, and credit you if you want that.
- This is a hobby project with no bug bounty.

## Versions

Only the latest commit on the default branch is supported. GhostShot is an experimental preview, tested in simulation only.
