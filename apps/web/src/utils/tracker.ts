import { behaviorApi } from '@/api';
import { tokenStore } from '@/api/request';

/**
 * 行为埋点（文档 23.3）。
 *
 * 事件统一命名与版本化，携带 TraceId 与租户标识。
 * 采集走异步旁路：批量缓冲 + 定时上报，失败静默丢弃，不阻塞页面交互。
 */

export type BehaviorEventType =
  | 'EXPOSURE'
  | 'CLICK'
  | 'FAVORITE'
  | 'CART'
  | 'ORDER'
  | 'PAY'
  | 'SEARCH'
  | 'REVIEW';

export interface TrackEvent {
  eventType: BehaviorEventType;
  eventName: string;
  targetType?: string;
  targetId?: string;
  payload?: Record<string, any>;
  occurredAt?: Date;
}

const BATCH_SIZE = 20;
const FLUSH_INTERVAL_MS = 5000;
const queue: TrackEvent[] = [];
let timer: number | null = null;

/** 生成 TraceId（与 request 拦截器同源格式） */
function currentTraceId(): string {
  return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 单条入队 */
export function track(event: TrackEvent): void {
  if (!tokenStore.access) return;
  queue.push({ ...event, occurredAt: event.occurredAt ?? new Date() } as TrackEvent);
  if (queue.length >= BATCH_SIZE) {
    void flush();
  } else if (timer === null) {
    timer = window.setTimeout(() => void flush(), FLUSH_INTERVAL_MS);
  }
}

/** 上报缓冲队列 */
export async function flush(): Promise<void> {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  if (!queue.length || !tokenStore.access) return;
  const events = queue.splice(0, BATCH_SIZE);
  try {
    await behaviorApi.batch({
      events: events.map((e) => ({
        ...e,
        traceId: currentTraceId(),
        occurredAt: e.occurredAt?.toISOString(),
      })),
    });
  } catch {
    // 埋点失败不影响主链路
  }
}

/** 常用埋点快捷方法 */
export const tracker = {
  /** 商品曝光 */
  exposure(spuId: string, scene: string) {
    track({
      eventType: 'EXPOSURE',
      eventName: 'spu_exposure',
      targetType: 'SPU',
      targetId: spuId,
      payload: { scene },
    });
  },
  /** 商品详情浏览 */
  productView(spuId: string, source?: string) {
    track({
      eventType: 'CLICK',
      eventName: 'spu_detail_view',
      targetType: 'SPU',
      targetId: spuId,
      payload: { source },
    });
  },
  /** 搜索 */
  search(keyword: string, resultCount: number) {
    track({
      eventType: 'SEARCH',
      eventName: 'product_search',
      payload: { keyword, resultCount },
    });
  },
  /** 加购 */
  addCart(skuId: string, quantity: number) {
    track({
      eventType: 'CART',
      eventName: 'cart_add',
      targetType: 'SKU',
      targetId: skuId,
      payload: { quantity },
    });
  },
  /** 收藏 */
  favorite(spuId: string) {
    track({
      eventType: 'FAVORITE',
      eventName: 'spu_favorite',
      targetType: 'SPU',
      targetId: spuId,
    });
  },
  /** 下单 */
  order(orderId: string, amount: number) {
    track({
      eventType: 'ORDER',
      eventName: 'order_created',
      targetType: 'ORDER',
      targetId: orderId,
      payload: { amount },
    });
  },
  /** 支付 */
  pay(orderId: string, amount: number) {
    track({
      eventType: 'PAY',
      eventName: 'order_paid',
      targetType: 'ORDER',
      targetId: orderId,
      payload: { amount },
    });
  },
  /** 评价 */
  review(spuId: string, score: number) {
    track({
      eventType: 'REVIEW',
      eventName: 'spu_review',
      targetType: 'SPU',
      targetId: spuId,
      payload: { score },
    });
  },
};

// 页面隐藏时尝试上报
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => void flush());
}
