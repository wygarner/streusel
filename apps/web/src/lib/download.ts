/** The fixed download name: never derived from a track name or an uploaded file. */
export const DOWNLOAD_NAME = 'streusel-pattern.js';

/** Saves `code` as a .js file through the browser's download, nothing else. */
export function downloadCode(code: string, filename = DOWNLOAD_NAME): void {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
