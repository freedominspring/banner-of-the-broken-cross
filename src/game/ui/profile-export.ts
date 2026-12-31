import { nativeAndroid } from '../../engine/native-android';
import { exportProfile, type Profile } from '../meta/save';
import { MenuPanel, type MenuContent } from './menu';

export async function copyProfileCode(code: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(code);
    return true;
  } catch { return false; }
}

/** Keep the full code selectable even on a host which cannot copy long text.
 * Never include the code, profile name or clipboard contents in diagnostics. */
export function openProfileExport(parent: HTMLElement, profile: Profile, onClose: () => void,
  sound: (id: string) => void): MenuPanel {
  const doc = parent.ownerDocument, code = exportProfile(profile);
  const field = doc.createElement('textarea');
  field.id = 'profile-export-code'; field.readOnly = true; field.spellcheck = false;
  field.rows = 4; field.value = code; field.wrap = 'off';
  field.setAttribute('aria-label', 'Complete profile code');
  Object.assign(field.style, { display: 'block', userSelect: 'text', width: '100%', boxSizing: 'border-box', margin: '10px 0' });
  const status = doc.createElement('p'); status.setAttribute('role', 'status');
  const copy = doc.createElement('button'), file = doc.createElement('button'), back = doc.createElement('button');
  copy.textContent = 'Copy code'; file.textContent = 'Save text file'; back.textContent = 'Back';
  const controls = [copy, file, back];
  for (const button of controls) { button.type = 'button'; button.style.margin = '5px'; }
  let closed = false, attempt = 0;
  const report = (message: string, ok: boolean) => {
    if (closed) return;
    status.textContent = message;
    sound(ok ? 'ui.confirm' : 'ui.error');
  };
  const finish = () => { panel.close(); onClose(); };
  back.onclick = finish;
  copy.onclick = async () => {
    const id = ++attempt;
    status.textContent = 'Copying…';
    const ok = await copyProfileCode(code);
    if (id !== attempt || closed) return;
    report(ok ? 'Complete profile code copied.' : 'Could not copy. Save a text file or select and copy the full code below.', ok);
    if (!ok) field.select();
  };
  const onResult = (event: Event) => {
    const result = (event as CustomEvent).detail;
    if (!file.disabled) return;
    file.disabled = false;
    report(result === 'saved' ? 'Profile saved to a text file.' : result === 'cancelled' ? 'File save cancelled.' : 'Could not save the file. The complete code is still here.', result === 'saved');
  };
  file.onclick = async () => {
    const id = ++attempt;
    const android = nativeAndroid();
    const desktop = (window as any).__BARBELO_DESKTOP__;
    try {
      status.textContent = 'Choose a location for the profile…';
      if (android) {
        file.disabled = true;
        if (!android.saveProfileText?.(code)) throw Error();
        return;
      }
      if (desktop?.invoke) {
        const saved = await desktop.invoke('export_profile', { code });
        if (id === attempt) report(saved ? 'Profile saved to a text file.' : 'File save cancelled.', saved === true);
        return;
      }
      const url = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
      try {
        const link = doc.createElement('a'); link.href = url; link.download = 'Banner-profile.txt'; link.click();
        status.textContent = 'Download requested. Check your browser downloads for the text file.';
      } finally { requestAnimationFrame(() => URL.revokeObjectURL(url)); }
    } catch { file.disabled = false; report('File save unavailable. Select and copy the full code below.', false); }
  };
  const content: MenuContent = {
    mount(host) {
      host.append(status, field, ...controls); copy.focus();
      window.addEventListener('barbelo-profile-export', onResult);
    },
    refresh() {},
    move(x, y) {
      const available = controls.filter(button => !button.disabled);
      const index = available.findIndex(button => doc.activeElement === button);
      available[(index + (x || y) + available.length) % available.length]?.focus();
    },
    confirm() { (controls.find(button => doc.activeElement === button) ?? copy).click(); },
    back() { finish(); return true; },
  };
  const panel = new MenuPanel(parent, { title: 'Export profile code', id: 'profile-export-dialog',
    sound, onBack: finish, onDispose: () => { closed = true; window.removeEventListener('barbelo-profile-export', onResult); },
    footer: 'Keep this code private. Import it from the Archive to restore your profile.',
    tabs: [{ name: 'Export', items: () => [], content }] });
  panel.root.setAttribute('role', 'dialog');
  copy.click();
  return panel;
}

export function saveRecovery(parent: HTMLElement, profiles: readonly Profile[], retry: () => boolean,
  resume: () => void, setPanel: (panel: MenuPanel) => void, sound: (id: string) => void) {
  let notice = 'Progress is still in memory. Free some storage and retry. You can export a backup before leaving the game.';
  const show = () => {
    const menu = new MenuPanel(parent, { title: 'Could not save progress', id: 'save-recovery', sound,
      footer: 'Retry to continue with your progress intact.',
      tabs: [{ name: 'Recovery', items: () => [
        { kind: 'text', label: 'Save pending', body: notice },
        { kind: 'button', id: 'retry-save', label: 'Retry save', action: () => {
          if (retry()) { menu.close(); resume(); return; }
          notice = 'The save is still pending. Check free space and that the original slot is available. Export a backup if you need to exit.';
          sound('ui.error'); menu.refresh();
        } },
        ...profiles.map((profile, index) => ({ kind: 'button' as const, label: profiles.length === 1 ? 'Export profile' : 'Export profile ' + (index + 1),
          action: () => setPanel(openProfileExport(parent, profile, show, sound)) })),
      ] }] });
    setPanel(menu);
  };
  show();
}
