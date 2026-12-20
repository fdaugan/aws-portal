# AWS service icons on account links: design

## Intent

The console links saved on an account (Logs, Buckets, Orders table…) are told apart only by their label. With the
official icon of each link's AWS service in front of it, they read at a glance, as in the console.

AWS's terms for its Architecture Icons allow them "to create architecture diagrams" and in whitepapers,
presentations, data sheets and posters (https://aws.amazon.com/architecture/icons/). They say nothing about apps or
giving the files to others. So the project ships no icon: each user downloads AWS's icon package and points the app
at it. Without it, links look as they do today.

## Goals

- An optional setting: off until the user loads the icons from their own copy of AWS's icon package, and they can be
  removed.
- Icons on account links, wherever links show: under the account's name and on favorite cards.
- Every service in the app's service list gets its icon.
- Loaded once, kept across restarts, no network request, and the package folder can be deleted afterwards.

## Non-goals

- Icons in the service pickers, the launcher or the default service.
- Services outside the app's service list (`shared/services.ts`): their links keep today's look.

## Anti-goals

- Any AWS icon file in the repository, its tests, the project page's screenshots or the release archive.
- Loading icons from AWS's servers.
- Running or rendering anything from the package as a script: an icon is only ever shown as an image.

## Approaches

1. **The user's own copy (chosen).** The user downloads the package from AWS and picks its folder in Settings. Nothing
   of AWS's in the repo; one manual step per user.
2. **Icons in the repository.** Works out of the box, but goes beyond what AWS's terms grant, and AWS could ask for
   removal. Rejected.
3. **Loading the console's own icons from AWS at run time.** Undocumented addresses that change, and network requests
   from a page that makes none. Rejected.

## Design

- **Catalog.** A table next to the app's service list maps each service id to its icon's file name, as AWS writes it:
  `s3` → `Arch_Amazon-Simple-Storage-Service_16.svg`, `lambda` → `Arch_AWS-Lambda_16.svg`. Billing and Cost Management
  has no service icon in the package; it uses the "Cloud Financial Management" category icon. The service list itself
  (`shared/services.ts`) doesn't change: the server keeps a copy of it, which a test compares entry by entry.
- **Which service a link is.** Its catalog id (`s3`), else the catalog entry whose console path starts the same way:
  the first part of the path (`dynamodbv2/home#tables` → DynamoDB), two parts under `codesuite/`. Any other link has
  no icon.
- **Loading (my call).** Settings gets a "Service icons" section. **Choose the icon package folder** opens the
  browser's folder picker (`<input type="file" webkitdirectory>`): the browser reads the files itself, so the server
  doesn't change and no path is typed. Chrome first asks "Upload N files to this site?"; nothing leaves the machine,
  the page only reads them. The app keeps the 16-pixel SVG of each catalog service, found by file name anywhere in the
  folder (`Arch_<base>_16.svg`, `Arch-Category_<base>_16.svg` for the category icon), so a later quarterly package
  whose folders moved still works. A file is kept only if it is an SVG document under 32 KB (the largest in the July
  2026 package is 7 KB). The section then says how many icons it found and from which folder ("34 of 34 service
  icons, from Icon-package_07312026"), with **Remove**. Like Backup, it acts right away, without Save.
- **Storage (my call).** Its own `localStorage` key, `aws-sessions:service-icons`, outside the settings: Export doesn't
  carry AWS's files, and each browser loads its own.
- **Display.** A 16-pixel icon before the link's label, as an `<img>` whose source is the SVG as a data URL (an SVG
  shown as an image runs no script and loads nothing). The external-link arrow after the label stays.
- **Tests** use small made-up SVGs with the right file names; none of AWS's files.
- **README.** A line in the features, and a Guide entry with AWS's download page.

## Left to the builder

The exact layout of the Settings section, the icon's vertical alignment, and the wording of messages.
