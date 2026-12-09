import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CacheStore } from '../../common/modules/cache/cache.interface';
import { CatalogService } from '../catalog/catalog.service';
import { InventoryService } from '../inventory/inventory.service';

export interface CartItem {
  skuId: string;
  spuId?: string;
  quantity: number;
  selected: boolean;
  addedAt: number;
  productName: string;
  skuName: string;
  image: string | null;
  price: number;
  stock: number;
  available: boolean;
  invalidReason?: string;
}

/**
 * 购物车服务（文档第 5 章）：
 * 结构：每用户一个 Redis Hash，key = cart:{userId}，field = skuId
 * value = 数量 + 选中态 + 加购时间 + 商品快照
 */
@Injectable()
export class CartService {
  private readonly maxQuantityPerSku = 999;

  constructor(
    private readonly cache: CacheStore,
    private readonly catalogService: CatalogService,
    private readonly inventoryService: InventoryService,
  ) {}

  private key(userId: string): string {
    return `cart:${userId}`;
  }

  async addItem(
    userId: string,
    skuId: string,
    quantity: number,
    selected = true,
  ): Promise<CartItem> {
    if (quantity <= 0) {
      throw new BadRequestException('数量必须大于 0');
    }
    const sku = await this.catalogService.getSku(skuId);
    if (!sku) throw new NotFoundException('SKU 不存在');
    if (sku.status !== 'ACTIVE') {
      throw new BadRequestException('商品已下架');
    }

    const current = await this.getItem(userId, skuId);
    const newQty = Math.min(
      (current?.quantity ?? 0) + quantity,
      this.maxQuantityPerSku,
    );

    const item: CartItem = {
      skuId,
      spuId: sku.spuId,
      quantity: newQty,
      selected,
      addedAt: current?.addedAt ?? Date.now(),
      productName: '',
      skuName: sku.name,
      image: sku.image,
      price: Number(sku.price) / 100,
      stock: 0,
      available: true,
    };

    const spu = await this.catalogService.getSpuList([sku.spuId]);
    item.productName = spu[0]?.title ?? '';

    await this.cache.hSet(this.key(userId), skuId, JSON.stringify(item));
    return item;
  }

  async updateQuantity(
    userId: string,
    skuId: string,
    quantity: number,
  ): Promise<CartItem> {
    const item = await this.getItem(userId, skuId);
    if (!item) throw new NotFoundException('购物车中不存在该商品');
    if (quantity <= 0) {
      await this.removeItem(userId, skuId);
      return { ...item, quantity: 0 };
    }
    const updated = {
      ...item,
      quantity: Math.min(quantity, this.maxQuantityPerSku),
    };
    await this.cache.hSet(this.key(userId), skuId, JSON.stringify(updated));
    return updated;
  }

  async setSelected(
    userId: string,
    skuId: string,
    selected: boolean,
  ): Promise<void> {
    const item = await this.getItem(userId, skuId);
    if (!item) throw new NotFoundException('购物车中不存在该商品');
    await this.cache.hSet(
      this.key(userId),
      skuId,
      JSON.stringify({ ...item, selected }),
    );
  }

  async setAllSelected(userId: string, selected: boolean): Promise<void> {
    const all = await this.getRawItems(userId);
    for (const item of all) {
      await this.cache.hSet(
        this.key(userId),
        item.skuId,
        JSON.stringify({ ...item, selected }),
      );
    }
  }

  async removeItem(userId: string, skuId: string): Promise<void> {
    await this.cache.hDel(this.key(userId), skuId);
  }

  async clear(userId: string): Promise<void> {
    await this.cache.hDelKey(this.key(userId));
  }

  /** 获取购物车（附实时价格/库存校验） */
  async getCart(userId: string): Promise<{ items: CartItem[]; totalAmount: number; totalQuantity: number }> {
    const raw = await this.getRawItems(userId);
    const items: CartItem[] = [];

    for (const item of raw) {
      const sku = await this.catalogService.getSku(item.skuId);
      if (!sku) {
        items.push({
          ...item,
          available: false,
          invalidReason: '商品已删除',
        });
        continue;
      }
      const spuList = await this.catalogService.getSpuList([sku.spuId]);
      const spu = spuList[0];
      const stock = await this.inventoryService.getAvailableStock(sku.id);

      const priceChanged = Number(sku.price) / 100 !== item.price;
      const onSale = spu?.status === 'ON_SALE' && sku.status === 'ACTIVE';
      const enoughStock = stock >= item.quantity;

      items.push({
        ...item,
        productName: spu?.title ?? item.productName,
        price: Number(sku.price) / 100,
        stock,
        available: onSale && enoughStock,
        invalidReason: !onSale
          ? '商品已下架'
          : !enoughStock
            ? `库存不足，仅剩 ${stock}`
            : priceChanged
              ? '价格已变动'
              : undefined,
      });
    }

    const validItems = items.filter((i) => i.available);
    const totalAmount = validItems
      .filter((i) => i.selected)
      .reduce((sum, i) => sum + Math.round(i.price * 100) * i.quantity, 0);
    const totalQuantity = validItems.reduce((sum, i) => sum + i.quantity, 0);

    return {
      items,
      totalAmount: totalAmount / 100,
      totalQuantity,
    };
  }

  /** 结算前实时校验：价格、库存、上下架（文档 5.3） */
  async validateForCheckout(
    userId: string,
  ): Promise<{ valid: boolean; items: CartItem[]; errors: string[] }> {
    const cart = await this.getCart(userId);
    const selected = cart.items.filter((i) => i.selected);
    const errors: string[] = [];

    if (!selected.length) {
      return { valid: false, items: [], errors: ['请至少选择一件商品'] };
    }

    for (const item of selected) {
      if (!item.available) {
        errors.push(`${item.productName}: ${item.invalidReason}`);
        continue;
      }
      const sku = await this.catalogService.getSku(item.skuId);
      if (sku && Number(sku.price) / 100 !== item.price) {
        errors.push(`${item.productName} 价格已变动，需重新确认`);
      }
    }

    return { valid: errors.length === 0, items: selected, errors };
  }

  /** 登录后合并购物车（文档 5.2） */
  async mergeCarts(
    userId: string,
    anonymousItems: CartItem[],
  ): Promise<{ merged: number; skipped: number }> {
    let merged = 0;
    let skipped = 0;
    for (const item of anonymousItems ?? []) {
      try {
        await this.addItem(userId, item.skuId, item.quantity, item.selected);
        merged += 1;
      } catch {
        skipped += 1;
      }
    }
    return { merged, skipped };
  }

  /** 取出选中项并清空（下单后调用） */
  async consumeSelected(userId: string, skuIds: string[]): Promise<void> {
    for (const skuId of skuIds) {
      await this.cache.hDel(this.key(userId), skuId);
    }
  }

  private async getItem(
    userId: string,
    skuId: string,
  ): Promise<CartItem | null> {
    const all = await this.getRawItems(userId);
    return all.find((i) => i.skuId === skuId) ?? null;
  }

  private async getRawItems(userId: string): Promise<CartItem[]> {
    const hash = await this.cache.hGetAll(this.key(userId));
    const items: CartItem[] = [];
    for (const raw of Object.values(hash)) {
      try {
        items.push(JSON.parse(raw) as CartItem);
      } catch {
        /* 跳过损坏数据 */
      }
    }
    return items.sort((a, b) => a.addedAt - b.addedAt);
  }
}
