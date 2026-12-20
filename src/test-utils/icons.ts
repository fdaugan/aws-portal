/** A made-up icon, shaped like the SVGs of AWS's icon package (none of AWS's files are in this repository). */
export const ICON_SVG =
  '<?xml version="1.0" encoding="UTF-8"?>\n<svg width="24px" height="24px" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect width="24" height="24" fill="#7AA116"/></svg>'

/** A file as a folder picker gives it: named after the last part of `path`, which is its `webkitRelativePath`. */
export function iconFile(path: string, text = ICON_SVG): File {
  const file = new File([text], path.split('/').pop()!, { type: path.endsWith('.svg') ? 'image/svg+xml' : '' })
  Object.defineProperty(file, 'webkitRelativePath', { value: path })
  return file
}
