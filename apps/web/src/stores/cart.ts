import { defineStore } from 'pinia';
import { cartApi } from '@/api';

export interface CartItem {
  skuId: string;
  spuId?: string;
  quantity: number;
  selected: boolean;
  productName: string;
  skuName: string;
  image: string | null;
  price: number;
  stock: number;
  available: boolean;
  invalidReason?: string;
}

export const useCartStore = defineStore('cart', {
  state: () => ({
    items: [] as CartItem[],
    totalAmount: 0,
    totalQuantity: 0,
    loaded: false,
  }),
  getters: {
    selectedItems: (state) => state.items.filter((i) => i.selected && i.available),
    selectedCount: (state) =>
      state.items.filter((i) => i.selected && i.available).length,
    invalidItems: (state) => state.items.filter((i) => !i.available),
  },
  actions: {
    async load() {
      const data = await cartApi.get();
      this.items = data.items ?? [];
      this.totalAmount = data.totalAmount ?? 0;
      this.totalQuantity = data.totalQuantity ?? 0;
      this.loaded = true;
    },
    async add(skuId: string, quantity: number) {
      await cartApi.add({ skuId, quantity });
      await this.load();
    },
    async updateQuantity(skuId: string, quantity: number) {
      await cartApi.update(skuId, quantity);
      await this.load();
    },
    async toggle(skuId: string, selected: boolean) {
      await cartApi.select(skuId, selected);
      await this.load();
    },
    async toggleAll(selected: boolean) {
      await cartApi.selectAll(selected);
      await this.load();
    },
    async remove(skuId: string) {
      await cartApi.remove(skuId);
      await this.load();
    },
    async clear() {
      await cartApi.clear();
      await this.load();
    },
  },
});
