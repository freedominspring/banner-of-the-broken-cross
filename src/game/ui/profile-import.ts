import { importProfile, SaveSlotConflict, type Profile } from '../meta/save';
import { MenuPanel, type MenuContent } from './menu';

export function openProfileImport(parent: HTMLElement, slot: number, replace: (profile: Profile) => void,
  onClose: () => void, sound: (id: string) => void): MenuPanel {
  const doc = parent.ownerDocument;
  const description = doc.createElement('p');
  description.textContent = `Paste a BARBELO1 code or open a text file to review replacing Save Slot ${slot + 1}.`;
  const label = doc.createElement('label');
  label.htmlFor = 'profile-import-code';
  label.textContent = 'Profile code';
  const field = doc.createElement('textarea');
  field.id = label.htmlFor;
  field.rows = 4;
  field.autocomplete = 'off';
  field.autocapitalize = 'off';
  field.spellcheck = false;
  Object.assign(field.style, { display: 'block', width: '100%', boxSizing: 'border-box', margin: '8px 0', resize: 'vertical', font: 'inherit' });
  // Keep native typing, paste and Tab in the form instead of the game input listener.
  field.addEventListener('keydown', event => event.stopPropagation());

  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  const file = doc.createElement('input');
  file.type = 'file'; file.accept = '.txt,text/plain'; file.setAttribute('aria-label', 'Open exported text file');
  file.onchange = async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    try {
      if (selected.size > 24 * 1024 * 1024) throw Error();
      const code = (await selected.text()).trim();
      if (selected !== file.files?.[0] || preview) return;
      if (!code.startsWith('BARBELO1.')) throw Error();
      field.value = code; status.textContent = 'Code loaded. Review the profile before replacing a save.'; review.focus();
    } catch { status.textContent = 'Choose a valid exported profile text file.'; sound('ui.error'); }
  };
  const review = doc.createElement('button'), cancel = doc.createElement('button');
  const accept = doc.createElement('button');
  review.type = cancel.type = accept.type = 'button';
  review.textContent = 'Review import';
  cancel.textContent = 'Cancel';
  accept.textContent = `Replace Save Slot ${slot + 1}`;
  accept.hidden = true;
  cancel.style.marginInlineStart = '12px';
  accept.style.marginInlineStart = '12px';

  let preview: Profile | null = null;
  const finished = () => { panel.close(); onClose(); };
  cancel.onclick = finished;
  review.onclick = () => {
    const imported = importProfile(field.value);
    if (!imported) {
      status.textContent = 'That code is damaged or does not contain a valid profile.';
      sound('ui.error');
      field.focus();
      return;
    }
    preview = imported;
    file.hidden = field.hidden = label.hidden = review.hidden = true;
    field.style.display = 'none';
    description.textContent = `Import Warden Rank ${imported.rank} into Save Slot ${slot + 1}? The slot’s current profile will be kept under Load Game → Previous Saves.`;
    status.textContent = '';
    cancel.style.marginInlineStart = '0';
    accept.hidden = false;
    cancel.focus();
    sound('ui.confirm');
  };
  accept.onclick = () => {
    if (!preview) return;
    try { replace(preview); }
    catch (error) {
      status.textContent = error instanceof SaveSlotConflict ? error.message : 'The import could not be saved. Your current profile is still in this slot.';
      sound('ui.error');
      return;
    }
    sound('ui.confirm');
    finished();
  };

  const content: MenuContent = {
    mount(host) {
      host.append(description, label, field, file, status, review, cancel, accept);
      field.focus();
    },
    refresh() {},
    move(x, y) {
      const controls = preview ? [cancel, accept] : [field, review, file, cancel];
      const index = controls.findIndex(control => control === doc.activeElement);
      controls[(index + (x || y) + controls.length) % controls.length]?.focus();
    },
    confirm() {
      if (doc.activeElement === review) review.click();
      else if (doc.activeElement === file) file.click();
      else if (doc.activeElement === cancel) cancel.click();
      else if (doc.activeElement === accept) accept.click();
      else review.focus();
    },
    back() { finished(); return true; },
  };
  const panel = new MenuPanel(parent, {
    title: 'Import profile code', id: 'profile-import-dialog', onBack: finished, sound,
    footer: 'Paste with your keyboard or touch controls. Review the destination before replacing a save.',
    tabs: [{ name: 'Import', items: () => [], content }],
  });
  panel.root.setAttribute('role', 'dialog');
  panel.root.setAttribute('aria-modal', 'true');
  panel.root.setAttribute('aria-label', 'Import profile code');
  return panel;
}
