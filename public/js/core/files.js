// Saving generated files. Home Screen apps on iPhone and iPad handle download links poorly,
// so they use the share sheet, which offers Save to Files.
export const homeScreenApp = () => globalThis.navigator?.standalone === true;

export function canShareFile(file) {
  try { return Boolean(navigator.canShare?.({ files: [file] })); } catch { return false; }
}

export function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Returns 'shared', 'cancelled' or 'downloaded'. Call it from a click so the share sheet is allowed.
export async function saveFile(file, { share = homeScreenApp(), title } = {}) {
  if (share && canShareFile(file)) {
    try {
      await navigator.share({ files: [file], ...(title ? { title } : {}) });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  downloadFile(file);
  return 'downloaded';
}
