# Haku · Synology

A Haku extension that shows how your Synology NAS is doing. It only reads, and changes nothing on the NAS.

![The widgets](docs/widgets-dark.png)

- **NAS** (2×1, 2×2, 4×2, 4×4): load, memory and space, and the first thing that needs a look. The processor's last day fills up from the moment you connect, because DSM keeps no history to ask for.
- **Storage** (2×1, 2×2, 4×2 to 4×6): how full each volume and USB disk is. Pick the NAS for all of them, where a small tile shows the fullest, or pick one volume. The bar turns amber from 90%.
- **Drives** (2×2, 4×2 to 4×6): the bays, with each drive's temperature and health.
- **Backups** (2×2, 4×2 to 4×6): Hyper Backup's last result and next run for each task, the ones with a problem first.

Processor, memory, temperatures, network speed and how full each volume is are sensors too.

Full pages can show the NAS's health, free space, drives and backups.

## Set it up

1. In DSM, create a user for Haku, without 2-factor authentication.
2. In Studio, add the Synology integration and enter the NAS's address, such as `http://192.168.1.20:5000` or `https://192.168.1.20:5001`, and that user's name and password.

What the user may see depends on its rights. DSM shows drives and Hyper Backup's tasks only to an administrator. An account that may only monitor the system can be enough for load and volumes, and the other widgets then say what they need.

DSM has no keys with fewer rights, so an administrator's password can do everything on the NAS. The extension sends it only to that address. With `http://` it crosses your network unencrypted, so prefer `https://`. For a self-signed certificate, compare and trust it on the connection's page in Studio.

A refused password is tried once. Haku then waits until you replace it, so DSM doesn't block Haku.

Haku reads the load every 30 seconds, backups every 5 minutes, and volumes and drives every 10 minutes.

## Develop

Needs Node 24. `npm install` brings [haku-sdk](https://github.com/satorusaka/Haku/blob/main/docs/sdk/getting-started.md), which has everything else.

| Command | What |
| --- | --- |
| `npm run preview` | The widgets with made-up data, at http://127.0.0.1:5181, following your edits |
| `npm run dev -- --settings settings.json` | The module in Haku's sandbox against your own NAS. Git ignores `settings.json`: `{ "address": "…", "account": "…", "password": "…" }` |
| `npm run build` | Rebuilds `release/` and `haku-extension.json` |
| `npm test` | The module in Haku's sandbox against a made-up NAS |
| `npm run verify` | Checks the release matches the source, Haku accepts it and every widget fits. Needs Chrome or Chromium |

| Path | What |
| --- | --- |
| `haku.config.ts` | The extension: its version, widgets, settings and what the module may reach |
| `src/dsm.ts` | DSM's web API: the sign-in, the session and its errors |
| `src/health.ts` | What DSM says about volumes, drives and backups, in words |
| `src/module.ts` | The module Haku runs in its sandbox: what to read when, and the reports |
| `src/capabilities.ts` | What the module reports to the four widgets |
| `src/nas.ts`, `src/storage.ts`, `src/drives.ts`, `src/backups.ts` | The widgets; `src/parts.ts` holds what they share |
| `src/complications.ts` | The small readings for full pages |
| `release/`, `haku-extension.json` | What Haku installs. Generated: run `npm run build` |

Not yet tested on a real NAS. Synology doesn't document most of these APIs, so the answers in `test/nas.ts` follow public libraries such as [py-synologydsm-api](https://github.com/mib1185/py-synologydsm-api).

Needs Haku 0.3.0.

## Release

Bump `version` in `haku.config.ts` (and a widget's own version if it changed), run `npm run build`, `npm test` and `npm run verify`, commit, then publish a GitHub Release whose tag is `v<version>`.

The icon is Synology's logo from [Dashboard Icons](https://github.com/homarr-labs/dashboard-icons) (Apache License 2.0), resized. It belongs to its owner, who has no part in this extension.
