# Kempt

Schedule AI coding agents to fix one recurring problem across a repository, in small batches that people review as pull requests.

## Setup

Prerequisites: Node 24, pnpm, Docker.

```bash
pnpm install
cp .env.example .env.local     # then fill in the GitHub App values
pnpm db:up                     # Postgres on localhost:5434
pnpm db:migrate                # apply migrations
pnpm dev                       # http://localhost:3000
```
