import { el, setText } from './dom';

/** Een knop die tekst kopieert. Mag dat niet van de browser, dan helpt `instead` de speler verder. */
export function copyButton(label: string, text: () => string, instead: () => void): HTMLButtonElement {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setText(button, 'Gekopieerd');
    } catch {
      instead();
      setText(button, 'Kopiëren mocht niet');
    }
    setTimeout(() => setText(button, label), 2500);
  };
  const button = el('button', { type: 'button', onclick: () => void copy() }, label);
  return button;
}

/** Een knop die eerst uitlegt wat er gebeurt en dan pas doet wat je vraagt. */
export function confirmButton(label: string, warning: string, yes: string, action: () => void) {
  const button = el('button', { type: 'button', className: 'quiet', onclick: () => ask(true) }, label);
  const no = el('button', { type: 'button', onclick: () => ask(false) }, 'Toch niet');
  const question = el('section', { className: 'question', hidden: true },
    el('p', {}, warning),
    el('div', { className: 'pair' }, el('button', { type: 'button', className: 'danger', onclick: () => { ask(false); action(); } }, yes), no),
  );
  const ask = (open: boolean) => {
    question.hidden = !open;
    button.hidden = open;
    (open ? no : button).focus();
  };
  return { root: el('div', { className: 'confirm' }, button, question), button };
}
