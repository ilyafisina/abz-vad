import { create } from 'zustand';

interface WarehouseState {
  /** Текущий выбранный склад для фильтров и форм (в пределах прав пользователя). */
  selectedWarehouseId: number | null;
  setSelectedWarehouse: (id: number | null) => void;
}

export const useWarehouseStore = create<WarehouseState>((set) => ({
  selectedWarehouseId: null,
  setSelectedWarehouse: (id) => set({ selectedWarehouseId: id }),
}));
