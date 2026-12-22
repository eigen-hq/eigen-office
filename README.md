# Eigen Office

The office of [Eigen](https://github.com/eigen-hq): apps for a team that work as one, with one
account and one AI, on [eigen-platform](https://github.com/eigen-hq/eigen-platform).

- **Workspace** – a team's areas with their files, chat, to-dos and agents: files and folders shared
  inside the team, tasks as list, board or timeline, notes and pages with drawings and handwriting,
  a library of fonts, slides, colours and icons, and agents that work in all of it.
- **Sender** – conversations, calls, calendar and mail.

Connect Claude or ChatGPT over MCP.

## Run it

Eigen Office runs on [eigen-platform](https://github.com/eigen-hq/eigen-platform): a cell installs
it from [`cell.yaml`](cell.yaml) and gives it accounts, admins, database, mail and models. To host
it yourself, host the platform – there is no standalone server setup.

## Desktop apps

Eigen Office, Cloud and Sender for Mac and Linux live in [`desktop/`](desktop) (`bun run desktop`
starts the first). While in development a release brings the server's image only; the last built
apps are on [release 0.1.3](https://github.com/eigen-hq/eigen-office/releases/tag/v0.1.3).

## Develop

Requirements: [Bun](https://bun.com) ≥ 1.3 and Node.js ≥ 22. The database is embedded (PGlite),
nothing else to install.

```bash
bun install
bun run dev        # API on :8787, web app on http://localhost:5173
bun run seed       # optional: demo workspace (wipes the local database)
```

Locally you are signed in as the dev owner (`AUTH_DEV_LOGIN`); copy `.env.example` to `.env` for
keys and other settings.

| Command             | What it does                                     |
| ------------------- | ------------------------------------------------ |
| `bun run dev`       | API + web app with hot reload                    |
| `bun run test`      | Unit and API tests (Vitest; not `bun test`)      |
| `bun run e2e`       | Browser tests (Playwright)                       |
| `bun run lint`      | ESLint                                           |
| `bun run typecheck` | TypeScript for every workspace                   |
| `bun run build`     | Production build                                 |
| `bun run start`     | Run the production build (`NODE_ENV=production`) |
| `bun run desktop`   | Build and start the desktop app (Electron)       |

## Contributing

Issues and pull requests are welcome; Eigen Office is developed in this repository. By opening
one you agree that your contribution is licensed under this repository's license (AGPL-3.0-only).
Please run `bun run lint && bun run typecheck && bun run test` first.

## License

Eigen Office is open source under the [GNU Affero General Public License v3.0](LICENSE)
(AGPL-3.0-only). You may use, change and host it, including commercially. If you distribute it, or
let others use a changed version over a network, you must offer them its complete source code
under the same license. Versions published before December 2026 were licensed under the EUPL-1.2.

The AGPL covers the code. The names Eigen, Eigen Office and Slider, their logos and the website's
texts and pictures (repository eigen-hq/eigen-website) are not licensed under it: all rights reserved.
