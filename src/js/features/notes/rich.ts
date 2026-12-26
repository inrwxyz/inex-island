// Minimal note editor controller: checklists, safe http/https links, and image paste
import { escHtmlText } from './helpers.js';

export function safeHttpUrl(raw: string): string | null {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch {
    // invalid url
  }
  return null;
}

export function plainToRichHtml(text: string): string {
  const clean = String(text || '');
  if (!clean) return '';
  return clean
    .split(/\r?\n/)
    .map((line) => (line ? `<div>${escHtmlText(line)}</div>` : '<div><br></div>'))
    .join('');
}

export function sanitizeNoteHtml(raw: string): string {
  const doc = new DOMParser().parseFromString(`<div>${String(raw || '')}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return '';

  const walk = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode((node.textContent || '').replace(/\u200B/g, ''));
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') return document.createElement('br');

    if (tag === 'a') {
      const safe = safeHttpUrl(el.getAttribute('href') || el.textContent || '');
      if (safe) {
        const a = document.createElement('a');
        a.className = 'qn-link';
        a.setAttribute('href', safe);
        a.setAttribute('title', safe);
        a.textContent = el.textContent?.trim() || safe;
        return a;
      }
    }

    if (tag === 'span' && el.classList.contains('ni')) {
      return null;
    }

    if (tag === 'div' && el.classList.contains('chk-row')) {
      const row = document.createElement('div');
      row.className = el.classList.contains('done') ? 'chk-row done' : 'chk-row';
      const box = document.createElement('span');
      box.className = 'chk-box';
      box.setAttribute('contenteditable', 'false');
      box.textContent = row.classList.contains('done') ? '\u2713' : '';
      const txt = document.createElement('span');
      txt.className = 'chk-txt';
      const srcTxt = el.querySelector('.chk-txt') || el;
      srcTxt.childNodes.forEach((ch) => {
        if (ch instanceof HTMLElement && ch.classList.contains('chk-box')) return;
        const c = walk(ch);
        if (c) txt.appendChild(c);
      });
      if (!txt.childNodes.length) txt.appendChild(document.createElement('br'));
      row.append(box, txt);
      return row;
    }

    if (tag === 'div' || tag === 'p') {
      const d = document.createElement('div');
      el.childNodes.forEach((ch) => { const c = walk(ch); if (c) d.appendChild(c); });
      if (!d.childNodes.length) d.appendChild(document.createElement('br'));
      return d;
    }

    // Unwrap legacy color, highlight, and bold spans to plain text
    const frag = document.createDocumentFragment();
    el.childNodes.forEach((ch) => { const c = walk(ch); if (c) frag.appendChild(c); });
    return frag;
  };

  const out = document.createElement('div');
  root.childNodes.forEach((ch) => { const c = walk(ch); if (c) out.appendChild(c); });
  return out.innerHTML;
}

export function extractPlainTextFromEl(editorEl: HTMLElement): string {
  const lines: string[] = [];
  const collectInline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent || '').replace(/\u200B/g, '');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    if (el.classList.contains('ni') || el.classList.contains('chk-box')) return '';
    if (el.tagName === 'BR') return '';
    let s = '';
    el.childNodes.forEach((ch) => { s += collectInline(ch); });
    return s;
  };

  let curInline = '';
  editorEl.childNodes.forEach((ch) => {
    if (ch.nodeType === Node.ELEMENT_NODE && ['DIV', 'P'].includes((ch as HTMLElement).tagName)) {
      if (curInline) { lines.push(curInline); curInline = ''; }
      lines.push(collectInline(ch));
    } else if (ch.nodeType === Node.ELEMENT_NODE && (ch as HTMLElement).tagName === 'BR') {
      lines.push(curInline);
      curInline = '';
    } else {
      curInline += collectInline(ch);
    }
  });
  if (curInline) lines.push(curInline);
  return lines.join('\n').replace(/\n+$/, '');
}

export interface RichEditorController {
  setContent: (text: string, html?: string) => void;
  setEditable: (on: boolean) => void;
  toggleChecklist: () => void;
  readValue: () => { text: string; html: string };
}

export interface RichEditorOptions {
  editorEl: HTMLElement;
  onChange: (text: string, html: string) => void;
  onLinkClick?: (url: string) => void;
  onImagePaste?: (file: File) => void;
  onImagePasteFallback?: () => void;
}

export function attachRichController(opts: RichEditorOptions): RichEditorController {
  const {
    editorEl,
    onChange,
    onLinkClick,
    onImagePaste,
    onImagePasteFallback
  } = opts;

  let editable = false;
  let lastRange: Range | null = null;

  const emitNow = (): void => {
    const html = sanitizeNoteHtml(editorEl.innerHTML);
    const text = extractPlainTextFromEl(editorEl);
    onChange(text, html);
  };

  const saveSelection = (): void => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && editorEl.contains(sel.anchorNode)) {
      lastRange = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = (): Selection | null => {
    const sel = window.getSelection();
    if (!sel) return null;
    if (lastRange && editorEl.contains(lastRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(lastRange);
    }
    return sel;
  };

  const currentLineBlock = (sel: Selection): HTMLElement => {
    if (!sel.rangeCount) return (editorEl.firstElementChild as HTMLElement) || editorEl;
    let node: Node | null = sel.anchorNode;
    while (node && node !== editorEl && node.parentNode !== editorEl) {
      node = node.parentNode;
    }
    return node && node.parentNode === editorEl && node instanceof HTMLElement ? node : editorEl;
  };

  const toggleLineChecklist = (sel: Selection): void => {
    const line = currentLineBlock(sel);
    if (line === editorEl) {
      const div = document.createElement('div');
      div.className = 'chk-row';
      div.innerHTML = '<span class="chk-box" contenteditable="false"></span><span class="chk-txt"><br></span>';
      editorEl.appendChild(div);
      const nr = document.createRange();
      const txt = div.querySelector('.chk-txt') || div;
      nr.selectNodeContents(txt);
      nr.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nr);
      lastRange = nr.cloneRange();
      return;
    }
    if (line.classList.contains('chk-row')) {
      const div = document.createElement('div');
      div.innerHTML = line.querySelector('.chk-txt')?.innerHTML || line.textContent || '<br>';
      line.replaceWith(div);
      const nr = document.createRange();
      nr.selectNodeContents(div);
      nr.collapse(false);
      sel.removeAllRanges();
      sel.addRange(nr);
      lastRange = nr.cloneRange();
    } else {
      const html = line.innerHTML || line.textContent || '<br>';
      line.className = 'chk-row';
      line.innerHTML = `<span class="chk-box" contenteditable="false"></span><span class="chk-txt">${html}</span>`;
      const nr = document.createRange();
      const txt = line.querySelector('.chk-txt') || line;
      nr.selectNodeContents(txt);
      nr.collapse(false);
      sel.removeAllRanges();
      sel.addRange(nr);
      lastRange = nr.cloneRange();
    }
  };

  const isCaretAtStartOfChkTxt = (sel: Selection, chkTxt: HTMLElement): boolean => {
    if (!sel.rangeCount || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    if (!chkTxt.contains(range.startContainer)) return false;
    const probe = document.createRange();
    probe.selectNodeContents(chkTxt);
    probe.setEnd(range.startContainer, range.startOffset);
    return probe.toString().replace(/\u200B/g, '').length === 0;
  };

  editorEl.addEventListener('keydown', (e) => {
    if (!editable) return;
    const sel = window.getSelection();
    if (e.key === 'Backspace' && sel && sel.rangeCount && sel.isCollapsed) {
      const line = currentLineBlock(sel);
      const chkTxt = line.classList.contains('chk-row')
        ? (line.querySelector('.chk-txt') as HTMLElement | null)
        : null;
      if (chkTxt && (isCaretAtStartOfChkTxt(sel, chkTxt) || sel.anchorNode === line)) {
        e.preventDefault();
        const plain = document.createElement('div');
        const inner = chkTxt.innerHTML.trim();
        plain.innerHTML = inner && inner !== '<br>' ? inner : '<br>';
        line.replaceWith(plain);
        const nr = document.createRange();
        nr.selectNodeContents(plain);
        nr.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nr);
        lastRange = nr.cloneRange();
        emitNow();
        return;
      }
    }
    if (e.key === 'Enter') {
      if (sel && sel.rangeCount && sel.isCollapsed) {
        const line = currentLineBlock(sel);
        const chkTxt = line.classList.contains('chk-row')
          ? (line.querySelector('.chk-txt') as HTMLElement | null)
          : null;
        if (chkTxt && (chkTxt.textContent || '').replace(/\u200B/g, '').trim() === '') {
          e.preventDefault();
          const plain = document.createElement('div');
          plain.innerHTML = '<br>';
          line.replaceWith(plain);
          const nr = document.createRange();
          nr.setStart(plain, 0);
          nr.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nr);
          lastRange = nr.cloneRange();
          emitNow();
          return;
        }
      }
      setTimeout(() => {
        const curSel = window.getSelection();
        if (curSel && curSel.rangeCount) {
          lastRange = curSel.getRangeAt(0).cloneRange();
        }
        emitNow();
      }, 0);
    }
  });

  editorEl.addEventListener('input', () => {
    if (!editable) return;
    saveSelection();
    emitNow();
  });

  editorEl.addEventListener('keyup', saveSelection);
  editorEl.addEventListener('mouseup', saveSelection);

  editorEl.addEventListener('click', (e) => {
    const link = (e.target as HTMLElement | null)?.closest('a.qn-link') as HTMLAnchorElement | null;
    if (link && (!editable || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const safe = safeHttpUrl(link.getAttribute('href') || link.textContent || '');
      if (safe) onLinkClick?.(safe);
      return;
    }
    const box = (e.target as HTMLElement | null)?.closest('.chk-box') as HTMLElement | null;
    if (!box) return;
    const row = box.closest('.chk-row');
    if (!row) return;
    row.classList.toggle('done');
    box.textContent = row.classList.contains('done') ? '\u2713' : '';
    emitNow();
  });

  editorEl.addEventListener('paste', (e) => {
    if (!editable) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((i) => i.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        onImagePaste?.(file);
        return;
      }
    }
    const plain = e.clipboardData?.getData('text/plain') || '';
    if (!plain) {
      e.preventDefault();
      onImagePasteFallback?.();
      return;
    }
    e.preventDefault();
    document.execCommand('insertText', false, plain);
  });

  return {
    setContent(text: string, html?: string): void {
      const next = html && html.trim() ? sanitizeNoteHtml(html) : plainToRichHtml(text);
      if (editorEl.innerHTML !== next) {
        editorEl.innerHTML = next;
      }
    },
    setEditable(on: boolean): void {
      editable = on;
      editorEl.contentEditable = on ? 'true' : 'false';
      editorEl.classList.toggle('is-ro', !on);
    },
    toggleChecklist(): void {
      if (!editable) return;
      editorEl.focus();
      const sel = restoreSelection();
      if (!sel) return;
      toggleLineChecklist(sel);
      emitNow();
    },
    readValue(): { text: string; html: string } {
      return {
        text: extractPlainTextFromEl(editorEl),
        html: sanitizeNoteHtml(editorEl.innerHTML)
      };
    }
  };
}
