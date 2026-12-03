---
title: "Quick start: running Claude Code in Docker Sandboxes"
description: "Docker Sandboxes (sbx) makes sandboxing a coding agent so easy. Here's what it needs and the commands I follow to go from install to a GitHub PR."
date: 2026-12-03
slug: "docker-sandboxes-quickstart"
tags: ["ai", "devtools", "devops", "guide"]
---

A few months ago I [containerised my coding agent](/reflections/containerising-my-coding-agent/) with a dev container, a hand-rolled firewall and a fair amount of `sudo` wrangling. This week I tried [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/), Docker's `sbx` CLI, and had Claude Code running in a sandbox within a few minutes. It was so easy to start that I wasn't sure what it actually needed, or whether I still needed VS Code at all.

This is the short version I'll follow myself. It's a quick start, not a deep dive, so for anything beyond these steps the [upstream docs](https://docs.docker.com/ai/sandboxes/) are the source of truth. I used `sbx` v0.55.0, so check the docs if a command looks different for you.

## What it needs

- **A supported machine.** I'm on an Apple silicon Mac; Windows 11 and Ubuntu 24.04+ work too. The [install page](https://docs.docker.com/ai/sandboxes/install/) has the details.
- **A Docker account.** `sbx login` signs you in through the browser.
- **No Docker Desktop.** This surprised me the most. `sbx` runs its own lightweight VM, so you don't need Docker Desktop or Docker Engine.
- **An agent account.** For Claude Code that's either an Anthropic API key or a Claude subscription.

Running sandboxes locally is free. You only pay if you use Docker's cloud sandboxes.

## Do I still need VS Code?

No. By default `sbx` mounts your current directory into the sandbox, so the agent edits the same files you see on your machine. You can watch the changes land in VS Code, any other editor, or just `git diff` in another terminal. The agent itself runs in the terminal.

That's a big difference from my dev container setup, where VS Code was the thing that built and ran the container. Here the editor is just a viewer you can swap out. To be honest, I'm still on the fence about whether I like working this way...

## Quick start

### 1. Install

```zsh
brew trust docker/tap/sbx
brew install docker/tap/sbx
```

### 2. Turn off telemetry

`sbx` collects basic usage data by default: command names, timings, your OS version and your Docker username. It doesn't collect your prompts or code. I'd rather opt out:

```zsh
sbx settings set telemetry.disabled true
sbx daemon restart
sbx settings get telemetry.disabled   # should print true
```

Don't skip the restart, I got caught out by this! I set it, didn't restart, and it still said `false` because the running daemon keeps its old value. Adding `export SBX_NO_TELEMETRY=1` to your shell profile works too.

### 3. Sign in and pick a network policy

```zsh
sbx login
sbx policy init balanced
```

`balanced` blocks outbound traffic by default and allows a baseline list: AI provider APIs, package managers, GitHub and container registries. Anything else gets blocked and you're asked to approve it. That's what my `init-firewall.sh` script did, in one command. The other presets are `allow-all` and `deny-all`.

### 4. Give it GitHub access

```zsh
sbx secret set github --command 'gh auth token'
```

This reuses the token from the `gh` CLI on my Mac. The secret is stored in the macOS Keychain, and a proxy on the host adds it to requests, so the token itself never sits inside the sandbox. If you use an API key for Claude instead of a subscription, `sbx secret set anthropic` works the same way.

### 5. Branch, then run Claude

```zsh
cd ~/dev/westernwilson.com
git checkout -b west/docs/my-new-post
sbx run claude
```

If you're on a Claude subscription, run `/login` inside Claude Code the first time. From there it's a normal Claude Code session, only it runs inside a sandbox.

### 6. Review and open the PR

Because the workspace is mounted, the changes are already in my working tree. I review them on the host as usual:

```zsh
git diff
git add -p
git commit
git push -u origin west/docs/my-new-post
gh pr create
```

There's also a `--clone` mode, `sbx run --clone claude .`, where the agent works on its own copy of the repo inside the sandbox and you fetch its branches through a `sandbox-<name>` remote. That's handy for running several agents at once. The [Git workflows page](https://docs.docker.com/ai/sandboxes/workflows/git/) walks through it.

### 7. Clean up

```zsh
sbx ls
sbx stop claude-westernwilson.com
sbx rm claude-westernwilson.com
```

Sandboxes are named `<agent>-<folder>` unless you pass `--name`. Stopping keeps the sandbox's state for next time, and removing deletes it.

## Compared to my dev container

In my last post I found a [gap in the firewall](/reflections/containerising-my-coding-agent/#gap-in-the-firewall): GitHub's IP ranges also cover `*.github.io`, so an IP allowlist let the agent reach any GitHub Pages site. My first suggested fix was to filter on hostname instead of IP, which is what `sbx` does. It's not airtight, `sbx policy --help` admits a denied host sharing an IP with an allowed one can still be reached, but it's better.

I'm not deleting my `.devcontainer/` yet. But for spinning up an agent on a repo with fewer guardrails, this is a lot less to maintain.

Further reading: the [Docker Sandboxes get started guide](https://docs.docker.com/ai/sandboxes/get-started/), [credentials](https://docs.docker.com/ai/sandboxes/configuration/credentials/), [network policies](https://docs.docker.com/ai/governance/local/) and the [FAQ](https://docs.docker.com/ai/sandboxes/faq/).
