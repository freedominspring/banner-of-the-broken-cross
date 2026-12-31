/** Reversible menu actions restore their own state and display a local error.
 * Ordinary changes must stay in memory until the recovery panel saves them. */
export type MenuSave = (onFailure?: 'rollback') => boolean | void;

export function commitMenuTransaction(save: MenuSave) {
  if (save('rollback') === false) throw new Error('Profile save declined');
}

export function archiveSaves(write: () => boolean | void, recover: (retry: () => boolean) => void) {
  let pending = false;
  function tryWrite() {
    try { return write() !== false; }
    catch { return false; }
  }
  function save(onFailure?: 'rollback') {
    if (pending) return false;
    if (tryWrite()) return true;
    if (onFailure === 'rollback') return false;
    pending = true;
    // A station (notably the Notice Board) can save during construction.
    // Finish the current event before replacing its menu with recovery.
    queueMicrotask(() => recover(() => {
      if (!pending || !tryWrite()) return false;
      pending = false;
      return true;
    }));
    return false;
  }
  return { save, get pending() { return pending; } };
}
