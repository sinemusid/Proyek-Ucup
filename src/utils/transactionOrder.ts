import { formatDateID, parseISODate } from './formatters';

export const TX_ORDER_STORAGE_KEY = 'fmt_tx_order_v1';

function getTxOrderStorageKey(scopeKey?: string): string {
  return scopeKey ? `${TX_ORDER_STORAGE_KEY}:${scopeKey}` : TX_ORDER_STORAGE_KEY;
}

/**
 * Maps YYYY-MM-DD -> ordered array of canonical transaction orderKeys in CHRONOLOGICAL (asc) order.
 * Position 0 = earliest in that day; last position = latest in that day.
 * When displayed newest-first (desc), the array is naturally read in reverse!
 */
export type TransactionOrderMap = Record<string, string[]>;

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function formatDateDividerLabel(isoDate: string): string {
  if (!isoDate) return '-';
  const dt = parseISODate(isoDate);
  const dayName = DAYS_ID[dt.getDay()] ?? '';
  return dayName ? `${dayName}, ${formatDateID(isoDate)}` : formatDateID(isoDate);
}

export function loadTransactionOrderMap(scopeKey?: string): TransactionOrderMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(getTxOrderStorageKey(scopeKey));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: TransactionOrderMap = {};
    for (const [dateKey, arr] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(arr)) {
        clean[dateKey] = arr.filter((v): v is string => typeof v === 'string' && v.length > 0);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveTransactionOrderMap(map: TransactionOrderMap, scopeKey?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(getTxOrderStorageKey(scopeKey), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Compare two items on the SAME date in chronological (asc) order.
 * Items registered in `orderMap[dateISO]` use their explicit index;
 * unregistered items fall back cleanly after registered ones by `aFallback - bFallback`.
 */
export function compareSameDayChronological(
  dateISO: string,
  aKey: string,
  bKey: string,
  aTieOrder: number,
  bTieOrder: number,
  aRowFallback: number,
  bRowFallback: number,
  orderMap: TransactionOrderMap = {}
): number {
  const dayOrder = orderMap[dateISO];
  if (dayOrder && dayOrder.length > 0) {
    const idxA = dayOrder.indexOf(aKey);
    const idxB = dayOrder.indexOf(bKey);
    if (idxA !== -1 && idxB !== -1) {
      return idxA - idxB;
    }
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
  }
  if (aTieOrder !== bTieOrder) return aTieOrder - bTieOrder;
  return aRowFallback - bRowFallback;
}

/**
 * Group an already-sorted list of items into consecutive date sections.
 */
export function groupByDateSections<T>(
  rows: T[],
  getDate: (row: T) => string
): Array<{ date: string; items: T[] }> {
  const sections: Array<{ date: string; items: T[] }> = [];
  for (const row of rows) {
    const d = (getDate(row) || '').slice(0, 10) || 'Tanpa Tanggal';
    const last = sections[sections.length - 1];
    if (last && last.date === d) {
      last.items.push(row);
    } else {
      sections.push({ date: d, items: [row] });
    }
  }
  return sections;
}

export interface OrderableRowRef {
  key: string;
  date: string;
  locked?: boolean;
}

export type ReorderDropTarget =
  | { type: 'row'; targetKey: string; position: 'before' | 'after' }
  | { type: 'divider'; date: string }
  | { type: 'step'; direction: 'up' | 'down' };

export interface ReorderResult {
  moved: boolean;
  sourceKey: string;
  sourceDate: string;
  targetDate: string;
  dateChanged: boolean;
  nextOrderMap: TransactionOrderMap;
}

/**
 * Compute new intra-day order and automatic targetDate when a transaction is dragged/moved
 * within a date section or across a date separator boundary.
 */
export function resolveTransactionReorder(
  visualRows: OrderableRowRef[],
  sourceKey: string,
  target: ReorderDropTarget,
  sortDir: 'asc' | 'desc',
  currentOrderMap: TransactionOrderMap
): ReorderResult {
  const movableRows = visualRows.filter((r) => !r.locked);
  const sourceIdx = movableRows.findIndex((r) => r.key === sourceKey);
  if (sourceIdx === -1) {
    return {
      moved: false,
      sourceKey,
      sourceDate: '',
      targetDate: '',
      dateChanged: false,
      nextOrderMap: currentOrderMap,
    };
  }

  const sourceRow = movableRows[sourceIdx];
  const sourceDate = sourceRow.date.slice(0, 10);
  const sections = groupByDateSections(movableRows, (r) => r.date.slice(0, 10));

  let targetDate = sourceDate;
  let targetVisualKeys: string[] = [];

  if (target.type === 'step') {
    const srcSecIdx = sections.findIndex((s) => s.date === sourceDate);
    if (srcSecIdx === -1) {
      return {
        moved: false,
        sourceKey,
        sourceDate,
        targetDate: sourceDate,
        dateChanged: false,
        nextOrderMap: currentOrderMap,
      };
    }
    const srcItems = sections[srcSecIdx].items.map((r) => r.key);
    const posInSec = srcItems.indexOf(sourceKey);

    if (target.direction === 'down') {
      if (posInSec < srcItems.length - 1) {
        // Swap down within same date section
        targetDate = sourceDate;
        targetVisualKeys = [...srcItems];
        [targetVisualKeys[posInSec], targetVisualKeys[posInSec + 1]] = [
          targetVisualKeys[posInSec + 1],
          targetVisualKeys[posInSec],
        ];
      } else if (srcSecIdx < sections.length - 1) {
        // Cross date separator below -> becomes first item in next date section
        const nextSec = sections[srcSecIdx + 1];
        targetDate = nextSec.date;
        targetVisualKeys = [sourceKey, ...nextSec.items.map((r) => r.key).filter((k) => k !== sourceKey)];
      } else {
        return {
          moved: false,
          sourceKey,
          sourceDate,
          targetDate: sourceDate,
          dateChanged: false,
          nextOrderMap: currentOrderMap,
        };
      }
    } else {
      // direction === 'up'
      if (posInSec > 0) {
        // Swap up within same date section
        targetDate = sourceDate;
        targetVisualKeys = [...srcItems];
        [targetVisualKeys[posInSec], targetVisualKeys[posInSec - 1]] = [
          targetVisualKeys[posInSec - 1],
          targetVisualKeys[posInSec],
        ];
      } else if (srcSecIdx > 0) {
        // Cross date separator above -> becomes last item in previous date section
        const prevSec = sections[srcSecIdx - 1];
        targetDate = prevSec.date;
        targetVisualKeys = [...prevSec.items.map((r) => r.key).filter((k) => k !== sourceKey), sourceKey];
      } else {
        return {
          moved: false,
          sourceKey,
          sourceDate,
          targetDate: sourceDate,
          dateChanged: false,
          nextOrderMap: currentOrderMap,
        };
      }
    }
  } else if (target.type === 'divider') {
    targetDate = target.date.slice(0, 10);
    const targetSec = sections.find((s) => s.date === targetDate);
    const existingKeys = (targetSec?.items ?? []).map((r) => r.key).filter((k) => k !== sourceKey);
    // Dropping directly on a date divider puts it at the top of that date section
    targetVisualKeys = [sourceKey, ...existingKeys];
  } else {
    // target.type === 'row'
    if (target.targetKey === sourceKey) {
      return {
        moved: false,
        sourceKey,
        sourceDate,
        targetDate: sourceDate,
        dateChanged: false,
        nextOrderMap: currentOrderMap,
      };
    }
    const targetRow = movableRows.find((r) => r.key === target.targetKey);
    if (!targetRow) {
      return {
        moved: false,
        sourceKey,
        sourceDate,
        targetDate: sourceDate,
        dateChanged: false,
        nextOrderMap: currentOrderMap,
      };
    }
    targetDate = targetRow.date.slice(0, 10);
    const targetSec = sections.find((s) => s.date === targetDate);
    const baseKeys = (targetSec?.items ?? []).map((r) => r.key).filter((k) => k !== sourceKey);
    const anchorIdx = baseKeys.indexOf(target.targetKey);
    if (anchorIdx === -1) {
      targetVisualKeys = [sourceKey, ...baseKeys];
    } else {
      const insertAt = target.position === 'before' ? anchorIdx : anchorIdx + 1;
      targetVisualKeys = [
        ...baseKeys.slice(0, insertAt),
        sourceKey,
        ...baseKeys.slice(insertAt),
      ];
    }
  }

  const nextOrderMap: TransactionOrderMap = { ...currentOrderMap };
  const dateChanged = targetDate !== sourceDate;

  if (dateChanged) {
    // Remove from source date custom order list if present
    const srcSec = sections.find((s) => s.date === sourceDate);
    const remainingSrcVisual = (srcSec?.items ?? [])
      .map((r) => r.key)
      .filter((k) => k !== sourceKey);
    if (remainingSrcVisual.length > 0) {
      nextOrderMap[sourceDate] =
        sortDir === 'desc' ? [...remainingSrcVisual].reverse() : remainingSrcVisual;
    } else {
      delete nextOrderMap[sourceDate];
    }
  }

  // Convert visual order back to chronological (asc) order for storage
  nextOrderMap[targetDate] =
    sortDir === 'desc' ? [...targetVisualKeys].reverse() : targetVisualKeys;

  return {
    moved: true,
    sourceKey,
    sourceDate,
    targetDate,
    dateChanged,
    nextOrderMap,
  };
}

/**
 * Remap a transaction key in the orderMap (e.g., when a Live Google Sheets edit produces a new rowIndex).
 */
export function remapOrderKey(
  orderMap: TransactionOrderMap,
  oldKey: string,
  newKey: string,
  targetDate?: string
): TransactionOrderMap {
  if (oldKey === newKey) return orderMap;
  const next: TransactionOrderMap = {};
  for (const [date, keys] of Object.entries(orderMap)) {
    next[date] = keys.map((k) => (k === oldKey ? newKey : k));
  }
  if (targetDate && next[targetDate] && !next[targetDate].includes(newKey)) {
    next[targetDate] = [...next[targetDate], newKey];
  }
  return next;
}
