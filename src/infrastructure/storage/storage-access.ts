/**
 * Restricts extension storage to trusted extension contexts (service worker and extension
 * pages). Content scripts and web pages cannot read or write settings.
 */
export async function restrictStorageToTrustedContexts(
  area: Pick<chrome.storage.StorageArea, 'setAccessLevel'>,
): Promise<void> {
  await area.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
}
