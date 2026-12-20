# AWS icons: download from AWS, and AWS icons for accounts: design

Extends `2026-12-20-service-icons-design.md` (service icons on links, read from a folder picked in Settings).

## Intent

Getting the icons should take one click instead of downloading, unzipping and picking a folder. And since the icons
are there, an account's icon can be one of AWS's, like the services and categories it is for.

## Goals

- **Settings → Service icons → Download from AWS**: the local server fetches AWS's current icon package and the page
  keeps its icons. Choosing a folder stays, as the way for networks that block AWS's site.
- All 16-pixel service icons (305 in the July 2026 package) and category icons (26) are kept, not only the 34 of the
  links.
- The account icon picker offers them in an **AWS** tab, searchable by name, next to today's **Material** icons.

## Non-goals

- Downloading without a click, or checking for a newer package on its own.
- The package's other icons (group, resource, 32- to 64-pixel sizes, PNG).

## Anti-goals

- Any AWS icon file in the repository, its tests or the release archive (unchanged).
- A request from the page to anything but the local server; an icon put into the page as markup (unchanged).
- A download from anywhere but AWS's own file server.

## Approaches

The approach is the one already chosen (each user's own copy, never in the repository); the new choice was the
trigger. **A click (chosen)**: nothing reaches AWS's site unless asked. **Without a click** (on at first start, and
again for each new package): rejected, since every install would download 14 MB from AWS unasked.

## Design

- **Server.** `POST /api/aws-icons` downloads the package and answers `{ "source": "<zip name without .zip>",
  "icons": { "<file name>": "<svg text>" } }`.
  - It reads `https://aws.amazon.com/architecture/icons/` and takes the first link to
    `https://d1.awsstatic.com/…/architecture-icon-release/Icon-package_….zip`. Only that host is accepted.
  - It downloads at most 50 MB and opens the zip in memory.
  - It keeps each entry whose file name is `Arch_<name>_16.svg` or `Arch-Category_<name>_16.svg`, is at most 32 KB
    (read from the zip's directory before reading the entry), is UTF-8 and is an SVG document (the same test as the
    page's). The first of two entries with the same name wins.
  - It uses the CLI's certificate bundle, as for the console sign-in call, and the proxy settings of the environment.
  - Errors get a message for the page: AWS's page unreachable, no package link on it, the download too large, not a
    zip, no icon in it.
  - In fake mode it answers made-up icons for a few names and makes no network call.
- **Browser storage.** The same key, `aws-sessions:service-icons`, now holds icons by file name:
  `{ "version": 2, "source": …, "icons": { "<file name>": "<svg text>" } }`. A value of the first format (by service
  id) is read through the table of link icons. About 0.9 MB for the July 2026 package.
- **Folder picker.** It keeps the same files as the download (all 16-pixel service and category icons).
- **Settings section.**
  - Buttons: **Download from AWS** (the main one, busy while it runs), **Choose a folder**, and **Remove** when icons
    are loaded.
  - Status: "<n> AWS icons (<m> of 34 services), from <source>".
  - Notices: success "<n> AWS icons downloaded"; on error, the server's message.
- **Links.** Unchanged: the table of 34 maps each link's service to its file name.
- **Account icons.**
  - The picker has two tabs, **AWS** and **Material**, opening on AWS when icons are loaded. The AWS tab is a grid of
    the loaded icons, each titled with its readable name: the file name without `Arch_` / `Arch-Category_` and
    `_16.svg`, dashes as spaces, and "(category)" after category icons. The search field filters on that name. Without
    icons, the tab says to download them in Settings → Service icons.
  - The account stores `aws:<file name>`. The avatar shows that icon filling it, as an `<img>` with a data URL; the
    account color isn't used for it. Without that icon in this browser, the avatar shows the initials.
- **Tests.** Made-up icons only. Python tests serve a made-up page and zip from a local HTTP server, or a fake opener.
- **README.** The Download button, the account icons, and the storage line.

## Left to the builder

Grid layout and sizes, the busy state, and message wording beyond the copy above.
