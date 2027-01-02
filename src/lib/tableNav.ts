import type React from 'react';

export type GridCellElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;

function isFocusableCell(el: HTMLElement | null): el is GridCellElement {
  if (!el) return false;
  return !(el as HTMLInputElement).disabled && el.offsetParent !== null;
}

export function handleTableArrowKey(
  ev: React.KeyboardEvent<GridCellElement>,
  prefix: string,
  row: number,
  col: number
) {
  const el = ev.currentTarget;
  const inp = el as HTMLInputElement;
  const isTextLike =
    el.tagName === 'INPUT' &&
    !['checkbox', 'radio', 'number', 'date', 'time'].includes(inp.type) &&
    inp.selectionStart !== null;

  let dRow = 0;
  let dCol = 0;
  if (ev.key === 'ArrowDown' || (ev.key === 'Enter' && el.tagName === 'INPUT')) {
    dRow = 1;
  } else if (ev.key === 'ArrowUp') {
    dRow = -1;
  } else if (ev.key === 'ArrowRight') {
    if (!isTextLike || inp.selectionStart === inp.value.length) dCol = 1;
  } else if (ev.key === 'ArrowLeft') {
    if (!isTextLike || inp.selectionStart === 0) dCol = -1;
  }

  if (dRow === 0 && dCol === 0) return;

  for (let step = 1; step <= 15; step++) {
    const candidate = document.getElementById(`${prefix}-${row + dRow * step}-${col + dCol * step}`);
    if (isFocusableCell(candidate)) {
      ev.preventDefault();
      candidate.focus();
      if (candidate.tagName === 'INPUT') {
        try { (candidate as HTMLInputElement).select(); } catch {}
      }
      return;
    }
  }
}

export function gridCellProps(prefix: string, row: number, col: number) {
  return {
    id: `${prefix}-${row}-${col}`,
    onFocus: (ev: React.FocusEvent<GridCellElement>) => {
      if (ev.currentTarget.tagName === 'INPUT') {
        try { (ev.currentTarget as HTMLInputElement).select(); } catch {}
      }
    },
    onKeyDown: (ev: React.KeyboardEvent<GridCellElement>) => handleTableArrowKey(ev, prefix, row, col),
  };
}