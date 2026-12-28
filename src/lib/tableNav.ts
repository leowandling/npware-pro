import type React from 'react';

export type GridCellElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;

/**
 * Excel-style arrow key + Enter navigation for editable tables.
 * Usage: <input {...gridCellProps('my-grid', rowIdx, colIdx)} />
 */
export function handleTableArrowKey(
  ev: React.KeyboardEvent<GridCellElement>,
  prefix: string,
  row: number,
  col: number
) {
  const el = ev.currentTarget;
  const isTextInput =
    el.tagName === 'INPUT' &&
    !['checkbox', 'radio', 'number', 'date', 'time'].includes((el as HTMLInputElement).type);

  let next: [number, number] | null = null;

  if (ev.key === 'ArrowDown' || (ev.key === 'Enter' && el.tagName === 'INPUT')) {
    next = [row + 1, col];
  } else if (ev.key === 'ArrowUp') {
    next = [row - 1, col];
  } else if (ev.key === 'ArrowRight') {
    const inp = el as HTMLInputElement;
    if (!isTextInput || inp.selectionStart === inp.value.length) {
      next = [row, col + 1];
    }
  } else if (ev.key === 'ArrowLeft') {
    const inp = el as HTMLInputElement;
    if (!isTextInput || inp.selectionStart === 0) {
      next = [row, col - 1];
    }
  }

  if (!next) return;
  const target = document.getElementById(`${prefix}-${next[0]}-${next[1]}`) as GridCellElement | null;
  if (target) {
    ev.preventDefault();
    target.focus();
    if (target.tagName === 'INPUT') {
      (target as HTMLInputElement).select();
    }
  }
}

export function gridCellProps(prefix: string, row: number, col: number) {
  return {
    id: `${prefix}-${row}-${col}`,
    onKeyDown: (ev: React.KeyboardEvent<GridCellElement>) => handleTableArrowKey(ev, prefix, row, col),
  };
}
