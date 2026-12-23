/**
 * In-app stand-ins for window.confirm / window.prompt. iOS shows those as
 * system alerts headed by the server address, which looks broken in the
 * home-screen app; a native <dialog> keeps Escape, focus return and the
 * dialog role, and can be styled like an iOS alert.
 */
type Ask = { message: string; value?: string; ok?: string; danger?: boolean };

let count = 0;

function open({ message, value, ok = '確定', danger }: Ask) {
  return new Promise<string | null>((resolve) => {
    const id = `fin-ask-${++count}`;
    const dialog = document.createElement('dialog');
    dialog.className = 'fin-ask';
    dialog.setAttribute('aria-labelledby', id);
    const form = document.createElement('form');
    form.method = 'dialog';
    const text = document.createElement('p');
    text.id = id;
    text.textContent = message;
    form.append(text);
    const input =
      value === undefined ? undefined : document.createElement('input');
    if (input) {
      input.value = value ?? '';
      input.setAttribute('aria-labelledby', id);
      input.autocomplete = 'off';
      form.append(input);
    }
    const buttons = document.createElement('div');
    // OK comes first in the DOM so Enter in the field submits it; CSS puts it on the right.
    for (const [label, result] of [
      [ok, 'ok'],
      ['取消', 'cancel'],
    ]) {
      const button = document.createElement('button');
      button.value = result;
      button.textContent = label;
      if (result === 'ok' && danger) button.className = 'fin-ask-danger';
      buttons.append(button);
    }
    form.append(buttons);
    dialog.append(form);
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok' ? (input?.value ?? '') : null);
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
    input?.select();
  });
}

/** Resolves true when the user confirms. */
export const ask = (message: string, ok?: string, danger = false) =>
  open({ message, ok, danger }).then((answer) => answer !== null);

/** Resolves the typed text, or null when cancelled. */
export const askText = (
  message: string,
  value = '',
  ok?: string,
  danger = false
) => open({ message, value, ok, danger });
