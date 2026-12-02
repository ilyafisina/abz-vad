import { create } from 'zustand';

/**
 * Результат сканирования для сценариев «сканер → форма».
 * Экран формы открывает сканер с параметром returnTo, сканер кладёт сюда результат.
 * productId есть, если код найден в справочнике; в режиме mode=raw (ввод кода
 * для нового товара) возвращается только считанный код.
 */
export interface ScanResult {
  code: string;
  target: string;
  productId?: number;
}

interface ScanState {
  lastScan: ScanResult | null;
  setLastScan: (scan: ScanResult | null) => void;
  consume: (target: string) => ScanResult | null;
}

export const useScanStore = create<ScanState>((set, get) => ({
  lastScan: null,
  setLastScan: (lastScan) => set({ lastScan }),
  consume: (target) => {
    const scan = get().lastScan;
    if (scan && scan.target === target) {
      set({ lastScan: null });
      return scan;
    }
    return null;
  },
}));
