import type React from 'react';

export type GridCellElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;

export interface TableArrowNavOptions {
  rowCount?: number;
  scrollToRow?: (rowIndex: number) => void;
}

function isFocusableCell(el: HTMLElement | null): el is GridCellElement {
  if (!el) return false;
  return !(el as HTMLInputElement).disabled && el.offsetParent !== null;
}

function focusGridCell(candidate: GridCellElement) {
  candidate.focus({ preventScroll: false });
  if (candidate.tagName === 'INPUT') {
    try {
      (candidate as HTMLInputElement).select();
    } catch {}
  }
}

export function handleTableArrowKey(
  ev: React.KeyboardEvent<GridCellElement>,
  prefix: string,
  row: number,
  col: number,
  options?: TableArrowNavOptions
) {
  const el = ev.currentTarget;
  const inp = el as HTMLInputElement;
  const isTextLike =
    el.tagName === 'INPUT' &&
    !['checkbox', 'radio', 'number', 'date', 'time'].includes(inp.type) &&
    inp.selectionStart !== null;

  const valLen = isTextLike ? inp.value.length : 0;
  const allSelected =
    isTextLike && inp.selectionStart === 0 && inp.selectionEnd === valLen;

  let dRow = 0;
  let dCol = 0;
  if (ev.key === 'ArrowDown' || (ev.key === 'Enter' && el.tagName === 'INPUT')) {
    dRow = 1;
  } else if (ev.key === 'ArrowUp') {
    dRow = -1;
  } else if (ev.key === 'ArrowRight') {
    if (!isTextLike || allSelected || inp.selectionStart === valLen) dCol = 1;
  } else if (ev.key === 'ArrowLeft') {
    if (!isTextLike || allSelected || inp.selectionStart === 0) dCol = -1;
  }

  if (dRow === 0 && dCol === 0) return;

  for (let step = 1; step <= 15; step++) {
    const nextRow = row + dRow * step;
    const nextCol = col + dCol * step;
    if (nextRow < 0 || nextCol < 0) break;
    if (options?.rowCount != null && nextRow >= options.rowCount) break;
    const candidate = document.getElementById(`${prefix}-${nextRow}-${nextCol}`);
    if (isFocusableCell(candidate)) {
      ev.preventDefault();
      focusGridCell(candidate);
      return;
    }
  }

  // Virtualized fallback: if vertical target row is scrolled out of the DOM, scroll it into view then focus.
  if (dRow !== 0 && options?.scrollToRow) {
    const targetRow = row + dRow;
    const maxRow = options.rowCount != null ? options.rowCount - 1 : Number.POSITIVE_INFINITY;
    if (targetRow >= 0 && targetRow <= maxRow) {
      ev.preventDefault();
      options.scrollToRow(targetRow);
      const tryFocus = (attemptsLeft: number) => {
        for (let step = 0; step <= 8; step++) {
          const probeRow = targetRow + dRow * step;
          if (probeRow < 0 || probeRow > maxRow) break;
          const elNext = document.getElementById(`${prefix}-${probeRow}-${col}`);
          if (isFocusableCell(elNext)) {
            focusGridCell(elNext);
            return;
          }
        }
        if (attemptsLeft > 0) {
          requestAnimationFrame(() => tryFocus(attemptsLeft - 1));
        }
      };
      requestAnimationFrame(() => tryFocus(2));
    }
  }
}

export function gridCellProps(
  prefix: string,
  row: number,
  col: number,
  options?: TableArrowNavOptions
) {
  return {
    id: `${prefix}-${row}-${col}`,
    onFocus: (ev: React.FocusEvent<GridCellElement>) => {
      if (ev.currentTarget.tagName === 'INPUT') {
        try {
          (ev.currentTarget as HTMLInputElement).select();
        } catch {}
      }
    },
    onKeyDown: (ev: React.KeyboardEvent<GridCellElement>) =>
      handleTableArrowKey(ev, prefix, row, col, options),
  };
}
