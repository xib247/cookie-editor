/**
 * Helper to save exported cookies to a file inside the browser's Downloads
 * folder through the downloads API.
 *
 * The destination is always relative to the Downloads folder, because an
 * extension cannot write to an arbitrary absolute path. A user-supplied
 * absolute path such as `/storage/emulated/0/Downloads/cookies/replit/`
 * is reduced to its part below the Downloads folder (`cookies/replit`).
 * When a file with the requested name already exists, a `-N` suffix is
 * inserted before the extension (`repl.json` -> `repl-1.json`) so an
 * existing file is never overwritten.
 */
export class FileExporter {
  /**
   * Normalizes a user-supplied destination directory into a path relative
   * to the Downloads folder. Strips a leading slash, a leading
   * `Downloads/` or `Download/` segment (so pasting an absolute path
   * works), and trailing slashes. Collapses duplicate separators and
   * backslashes.
   * @param {string} dir Raw directory as typed by the user.
   * @return {string} Clean relative directory, '' for the Downloads root.
   */
  static normalizeDir(dir) {
    if (!dir) {
      return '';
    }
    let clean = String(dir).replace(/\\/g, '/').trim();
    clean = clean.replace(/^\/+/, '');
    clean = clean.replace(/^(?:.*\/)?Downloads?\//i, '');
    clean = clean.replace(/\/+/g, '/').replace(/\/+$/, '');
    if (clean === '.' || clean === '..') {
      return '';
    }
    return clean;
  }

  /**
   * Sanitizes a file name: removes characters that are illegal in file
   * names and trims whitespace. Falls back to `cookies` when nothing
   * usable remains.
   * @param {string} filename Raw file name without extension.
   * @return {string} Safe file name without extension.
   */
  static sanitizeFilename(filename) {
    const withoutIllegal = String(filename || '').replace(/[\\/:*?"<>|]/g, '');
    const withoutControl = [...withoutIllegal]
      .filter(ch => {
        const code = ch.charCodeAt(0);
        return code >= 0x20 && code !== 0x7f;
      })
      .join('');
    const clean = withoutControl.trim();
    return clean || 'cookies';
  }

  /**
   * Normalizes a file extension: lowercases it, strips a leading dot and
   * falls back to `json` when it is empty.
   * @param {string} ext Raw extension as typed or selected by the user.
   * @return {string} Extension without the dot.
   */
  static normalizeExt(ext) {
    const clean = String(ext || '')
      .trim()
      .toLowerCase()
      .replace(/^\./, '');
    return clean || 'json';
  }

  /**
   * Builds the relative download path `<dir>/<filename>.<ext>`.
   * @param {string} dir Destination directory, relative to Downloads.
   * @param {string} filename File name without extension.
   * @param {string} ext File extension without the dot.
   * @return {string} Relative path inside the Downloads folder.
   */
  static buildRelativePath(dir, filename, ext) {
    const cleanDir = FileExporter.normalizeDir(dir);
    const name = FileExporter.sanitizeFilename(filename);
    const cleanExt = FileExporter.normalizeExt(ext);
    const file = `${name}.${cleanExt}`;
    return cleanDir ? `${cleanDir}/${file}` : file;
  }

  /**
   * Returns the file name with a `-N` suffix inserted before the
   * extension. A suffix of 0 returns the plain name.
   * @param {string} filename Base file name without extension.
   * @param {string} ext Extension without the dot.
   * @param {number} n Suffix number (0 = no suffix).
   * @return {string} File name with the requested suffix.
   */
  static suffixedName(filename, ext, n) {
    const name = FileExporter.sanitizeFilename(filename);
    const cleanExt = FileExporter.normalizeExt(ext);
    return n > 0 ? `${name}-${n}.${cleanExt}` : `${name}.${cleanExt}`;
  }

  /**
   * Checks whether a relative path already exists in the download history.
   * The downloads API only reports history, so a file deleted from disk
   * but still listed is treated as taken (safe), and a file on disk but
   * missing from history is not seen (the download below still uses
   * `conflictAction: 'uniquify'` so it is never overwritten).
   * @param {object} downloadsApi The downloads API (browser.downloads).
   * @param {string} relativePath Relative path to check.
   * @return {Promise<boolean>} True when a download with that path exists.
   */
  static async pathExists(downloadsApi, relativePath) {
    if (!downloadsApi || typeof downloadsApi.search !== 'function') {
      return false;
    }
    const base = relativePath.split('/').pop();
    let items;
    try {
      items = (await downloadsApi.search({ filename: base })) || [];
    } catch {
      return false;
    }
    const wanted = `/${relativePath}`;
    return items.some(item => {
      if (!item || typeof item.filename !== 'string') {
        return false;
      }
      const absolute = item.filename.replace(/\\/g, '/');
      return absolute === relativePath || absolute.endsWith(wanted);
    });
  }

  /**
   * Finds the first free relative path, appending a `-N` suffix before the
   * extension when a file with the same name already exists. Falls back to
   * the base path when the downloads API is unavailable.
   * @param {object} downloadsApi The downloads API (browser.downloads).
   * @param {string} dir Destination directory, relative to Downloads.
   * @param {string} filename File name without extension.
   * @param {string} ext File extension without the dot.
   * @param {function(string): void} [onProgress] Optional progress reporter.
   * @return {Promise<string>} A free relative path.
   */
  static async findFreePath(downloadsApi, dir, filename, ext, onProgress) {
    const cleanDir = FileExporter.normalizeDir(dir);
    const name = FileExporter.sanitizeFilename(filename);
    const cleanExt = FileExporter.normalizeExt(ext);
    for (let n = 0; n < 1000; n++) {
      const file = FileExporter.suffixedName(name, cleanExt, n);
      const relativePath = cleanDir ? `${cleanDir}/${file}` : file;
      const exists = await FileExporter.pathExists(downloadsApi, relativePath);
      if (!exists) {
        if (onProgress) {
          onProgress(`Step 3/5: free name is ${relativePath}.`);
        }
        return relativePath;
      }
      if (onProgress) {
        onProgress(`Step 3/5: ${relativePath} exists, trying the next name.`);
      }
    }
    return FileExporter.buildRelativePath(cleanDir, name, cleanExt);
  }

  /**
   * Waits for a download to finish and verifies it completed. Throws when
   * the download is interrupted (for example the destination is not
   * writable), so a failed write is never reported as a success.
   * @param {object} downloadsApi The downloads API (browser.downloads).
   * @param {number} downloadId The id returned by downloads.download().
   * @param {function(string): void} [onProgress] Optional progress reporter.
   * @return {Promise<void>}
   */
  static async waitForCompletion(downloadsApi, downloadId, onProgress) {
    if (!downloadsApi || typeof downloadsApi.search !== 'function') {
      if (onProgress) {
        onProgress(
          'Step 5/5: cannot verify the download (no search API); ' +
            'assuming it started.'
        );
      }
      return;
    }
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const items = await downloadsApi.search({ id: downloadId });
      const item = items && items[0];
      if (item) {
        if (item.state === 'complete') {
          if (onProgress) {
            onProgress('Step 5/5: download completed.');
          }
          return;
        }
        if (item.state === 'interrupted') {
          throw new Error(
            `Download interrupted${item.error ? `: ${item.error}` : ''}.`
          );
        }
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error('Download did not finish in time.');
  }

  /**
   * Saves `content` to a file under the Downloads folder. The file name
   * gets a `-N` suffix when a file with the same name already exists, so
   * an existing file is never overwritten.
   * @param {object} downloadsApi The downloads API (browser.downloads).
   * @param {string} content File content.
   * @param {string} dir Destination directory, relative to Downloads.
   * @param {string} filename File name without extension.
   * @param {string} ext File extension without the dot.
   * @param {function(string): void} [onProgress] Optional progress reporter.
   * @return {Promise<string>} The relative path that was requested.
   */
  /**
   * Saves `content` to a file under the Downloads folder. The file name
   * gets a `-N` suffix when a file with the same name already exists, so
   * an existing file is never overwritten. When `options.askLocation` is
   * true, the browser shows its save dialog so the user picks the
   * destination: the downloads API cannot write outside the Downloads
   * folder, so the dialog is the only way to choose an arbitrary path.
   * @param {object} downloadsApi The downloads API (browser.downloads).
   * @param {string} content File content.
   * @param {string} dir Destination directory, relative to Downloads.
   * @param {string} filename File name without extension.
   * @param {string} ext File extension without the dot.
   * @param {function(string): void} [onProgress] Optional progress reporter.
   * @param {object} [options={}] Extra options.
   * @param {boolean} [options.askLocation=false] Show the save dialog.
   * @return {Promise<string>} The relative path that was requested.
   */
  static async save(
    downloadsApi,
    content,
    dir,
    filename,
    ext,
    onProgress,
    options = {}
  ) {
    if (!downloadsApi || typeof downloadsApi.download !== 'function') {
      throw new Error('The downloads API is not available in this browser.');
    }
    const relativePath = await FileExporter.findFreePath(
      downloadsApi,
      dir,
      filename,
      ext,
      onProgress
    );
    const cleanExt = FileExporter.normalizeExt(ext);
    const mime = cleanExt === 'json' ? 'application/json' : 'text/plain';
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    try {
      const askLocation = options.askLocation === true;
      if (onProgress) {
        onProgress(
          askLocation
            ? `Step 4/5: showing the save dialog for ${relativePath}...`
            : `Step 4/5: starting the download of ${relativePath}...`
        );
      }
      const downloadId = await downloadsApi.download({
        url,
        filename: relativePath,
        conflictAction: 'uniquify',
        saveAs: askLocation,
      });
      if (onProgress) {
        onProgress(
          `Step 4/5: download started (id ${downloadId}), ` +
            'waiting for it to finish...'
        );
      }
      await FileExporter.waitForCompletion(
        downloadsApi,
        downloadId,
        onProgress
      );
    } finally {
      URL.revokeObjectURL(url);
    }
    return relativePath;
  }
}
