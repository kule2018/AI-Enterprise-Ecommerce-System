import { http, tokenStore } from './request';

// ---------------------------------------------------------------- 认证

export const authApi = {
  login: (data: { tenantCode: string; username: string; password: string }) =>
    http.post('/auth/login', data),
  logout: () => http.post('/auth/logout'),
  profile: () => http.get('/auth/profile'),
  tenants: () => http.get('/tenants/public'),
};

// ---------------------------------------------------------------- 商品

export const catalogApi = {
  categories: () => http.get('/catalog/categories'),
  brands: () => http.get('/catalog/brands'),
  spus: (params?: any) => http.get('/catalog/spus', params),
  detail: (id: string) => http.get(`/catalog/spus/${id}`),
  createSpu: (data: any) => http.post('/catalog/spus', data),
  updateSpu: (id: string, data: any) => http.put(`/catalog/spus/${id}`, data),
  updateSku: (id: string, data: any) => http.put(`/catalog/skus/${id}`, data),
  changeStatus: (id: string, status: string) =>
    http.put(`/catalog/spus/${id}/status`, { status }),
  audit: (id: string, data: any) => http.post(`/catalog/spus/${id}/audit`, data),
  pendingAudit: (params?: any) =>
    http.get('/catalog/spus/audit/pending', params),
  createCategory: (data: any) => http.post('/catalog/categories', data),
  createBrand: (data: any) => http.post('/catalog/brands', data),
  search: (params?: any) => http.get('/catalog/search', params),
};

// ---------------------------------------------------------------- 购物车

export const cartApi = {
  get: () => http.get('/cart'),
  add: (data: { skuId: string; quantity: number; selected?: boolean }) =>
    http.post('/cart/items', data),
  update: (skuId: string, quantity: number) =>
    http.put(`/cart/items/${skuId}`, { quantity }),
  select: (skuId: string, selected: boolean) =>
    http.put(`/cart/items/${skuId}/selected`, { selected }),
  selectAll: (selected: boolean) => http.put('/cart/selected', { selected }),
  remove: (skuId: string) => http.delete(`/cart/items/${skuId}`),
  clear: () => http.delete('/cart'),
  validate: () => http.post('/cart/validate'),
};

// ---------------------------------------------------------------- 订单

export const orderApi = {
  create: (data: any) => http.post('/orders', data),
  list: (params?: any) => http.get('/orders', params),
  detail: (id: string) => http.get(`/orders/${id}`),
  logs: (id: string) => http.get(`/orders/${id}/logs`),
  cancel: (id: string, reason?: string) =>
    http.post(`/orders/${id}/cancel`, { reason }),
  receive: (id: string) => http.post(`/orders/${id}/receive`),
  updateReceiver: (id: string, data: any) =>
    http.post(`/orders/${id}/receiver`, data),
};

// ---------------------------------------------------------------- 支付

export const paymentApi = {
  create: (data: any) => http.post('/payments', data),
  list: (params?: any) => http.get('/payments', params),
  methods: (params?: any) => http.get('/payments/methods', params),
  receivables: (params?: any) => http.get('/payments/receivables', params),
  settleReceivable: (id: string) =>
    http.post(`/payments/receivables/${id}/settle`),
  mockSuccess: (paymentNo: string) =>
    http.post(`/payments/mock/${paymentNo}/success`),
};

export const refundApi = {
  apply: (data: any) => http.post('/refunds', data),
  audit: (id: string, data: any) => http.post(`/refunds/${id}/audit`, data),
  list: (params?: any) => http.get('/refunds', params),
};

// ---------------------------------------------------------------- 库存

export const inventoryApi = {
  warehouses: () => http.get('/inventory/warehouses'),
  createWarehouse: (data: any) => http.post('/inventory/warehouses', data),
  stock: (skuId: string) => http.get(`/inventory/stock/${skuId}`),
  initStock: (data: any) => http.post('/inventory/stock', data),
  adjust: (data: any) => http.post('/inventory/stock/adjust', data),
  changes: (params?: any) => http.get('/inventory/changes', params),
  stocktakes: (params?: any) => http.get('/inventory/stocktakes', params),
  createStocktake: (data: any) => http.post('/inventory/stocktakes', data),
  submitStocktake: (id: string, items: any[]) =>
    http.post(`/inventory/stocktakes/${id}/submit`, { items }),
  approveStocktake: (id: string, remark?: string) =>
    http.post(`/inventory/stocktakes/${id}/approve`, { remark }),
  transfers: (params?: any) => http.get('/inventory/transfers', params),
  createTransfer: (data: any) => http.post('/inventory/transfers', data),
  dispatchTransfer: (id: string) => http.post(`/inventory/transfers/${id}/dispatch`),
  receiveTransfer: (id: string) => http.post(`/inventory/transfers/${id}/receive`),
  cancelTransfer: (id: string, remark?: string) =>
    http.post(`/inventory/transfers/${id}/cancel`, { remark }),
};

// ---------------------------------------------------------------- 履约

export const fulfillmentApi = {
  shipments: (params?: any) => http.get('/fulfillment/shipments', params),
  byOrder: (orderId: string) =>
    http.get(`/fulfillment/shipments/by-order/${orderId}`),
  ship: (orderId: string, data: any) =>
    http.post(`/fulfillment/orders/${orderId}/ship`, data),
  split: (orderId: string) => http.post(`/fulfillment/orders/${orderId}/split`),
  shipByShipment: (shipmentId: string, data: any) =>
    http.post(`/fulfillment/shipments/${shipmentId}/ship`, data),
  addTrack: (shipmentId: string, data: any) =>
    http.post(`/fulfillment/shipments/${shipmentId}/track`, data),
  sign: (shipmentId: string) => http.post(`/fulfillment/shipments/${shipmentId}/sign`),
  overdue: () => http.get('/fulfillment/overdue'),
  route: (orderId: string) => http.get(`/fulfillment/route/${orderId}`),
};

// ---------------------------------------------------------------- 营销

export const promotionApi = {
  coupons: () => http.get('/promotions/coupons'),
  createCoupon: (data: any) => http.post('/promotions/coupons', data),
  claimCoupon: (id: string) => http.post(`/promotions/coupons/${id}/claim`),
  myCoupons: (status?: string) =>
    http.get('/promotions/my-coupons', { status }),
  activities: () => http.get('/promotions/activities'),
  createActivity: (data: any) => http.post('/promotions/activities', data),
  stackRules: () => http.get('/promotions/stack-rules'),
  createStackRule: (data: any) => http.post('/promotions/stack-rules', data),
  updateStackRule: (id: string, data: any) =>
    http.put(`/promotions/stack-rules/${id}`, data),
};

// ---------------------------------------------------------------- 售后

export const afterSaleApi = {
  apply: (data: any) => http.post('/aftersales', data),
  audit: (id: string, data: any) => http.post(`/aftersales/${id}/audit`, data),
  list: (params?: any) => http.get('/aftersales', params),
  mineDetail: (id: string) => http.get(`/aftersales/mine/${id}`),
  mineCancel: (id: string) => http.post(`/aftersales/mine/${id}/cancel`),
  submitReturnTracking: (id: string, data: any) =>
    http.post(`/aftersales/mine/${id}/return-tracking`, data),
  returnReceipts: (params?: any) => http.get('/aftersales/return-receipts', params),
  receiveReturn: (id: string, data: any) =>
    http.post(`/aftersales/return-receipts/${id}/receive`, data),
  inspectReturn: (id: string, data: any) =>
    http.post(`/aftersales/return-receipts/${id}/inspect`, data),
};

// ---------------------------------------------------------------- 评价

export const reviewApi = {
  create: (data: any) => http.post('/reviews', data),
  list: (params?: any) => http.get('/reviews', params),
  mine: (params?: any) => http.get('/reviews/mine', params),
  aggregate: (spuId: string) => http.get(`/reviews/aggregate/${spuId}`),
  reviewable: () => http.get('/reviews/reviewable'),
  pending: (params?: any) => http.get('/reviews/audit/pending', params),
  audit: (id: string, data: any) => http.post(`/reviews/${id}/audit`, data),
  reply: (id: string, content: string) =>
    http.post(`/reviews/${id}/reply`, { content }),
  helpful: (id: string) => http.post(`/reviews/${id}/helpful`),
};

// ---------------------------------------------------------------- 通知与工单

export const notificationApi = {
  list: (params?: any) => http.get('/notifications', params),
  adminList: (params?: any) => http.get('/notifications/admin', params),
  unreadCount: () => http.get('/notifications/unread-count'),
  markRead: (id: string) => http.post(`/notifications/${id}/read`),
};

export const ticketApi = {
  create: (data: any) => http.post('/tickets', data),
  list: (params?: any) => http.get('/tickets', params),
  mine: (params?: any) => http.get('/tickets/mine', params),
  handle: (id: string, data: any) => http.post(`/tickets/${id}/handle`, data),
  overdue: () => http.get('/tickets/overdue'),
};

// ---------------------------------------------------------------- 收藏与足迹

export const favoriteApi = {
  add: (data: any) => http.post('/favorites', data),
  remove: (spuId: string) => http.delete(`/favorites/${spuId}`),
  list: (params?: any) => http.get('/favorites', params),
  groups: () => http.get('/favorites/groups'),
};

export const browsingHistoryApi = {
  record: (data: any) => http.post('/browsing-history', data),
  list: (params?: any) => http.get('/browsing-history', params),
  clear: () => http.delete('/browsing-history'),
};

export const recommendationApi = {
  guess: (limit?: number) => http.get('/recommendations', { limit }),
  related: (spuId: string, limit?: number) =>
    http.get(`/recommendations/related/${spuId}`, { limit }),
};

// ---------------------------------------------------------------- 运费模板

export const freightApi = {
  templates: (params?: any) => http.get('/freight-templates', params),
  create: (data: any) => http.post('/freight-templates', data),
  update: (id: string, data: any) => http.put(`/freight-templates/${id}`, data),
  calculate: (data: any) => http.post('/freight-templates/calculate', data),
};

// ---------------------------------------------------------------- 地址

export const addressApi = {
  list: () => http.get('/addresses'),
  create: (data: any) => http.post('/addresses', data),
  update: (id: string, data: any) => http.put(`/addresses/${id}`, data),
  remove: (id: string) => http.delete(`/addresses/${id}`),
};

// ---------------------------------------------------------------- 用户权限

export const userApi = {
  list: (params?: any) => http.get('/users', params),
  create: (data: any) => http.post('/users', data),
  update: (id: string, data: any) => http.put(`/users/${id}`, data),
  remove: (id: string) => http.delete(`/users/${id}`),
};

export const roleApi = {
  list: () => http.get('/roles'),
  create: (data: any) => http.post('/roles', data),
  setPermissions: (id: string, permissionCodes: string[]) =>
    http.put(`/roles/${id}/permissions`, { permissionCodes }),
};

export const permissionApi = {
  list: () => http.get('/permissions'),
};

export const orgApi = {
  list: () => http.get('/orgs'),
  create: (data: any) => http.post('/orgs', data),
};

export const tenantApi = {
  list: () => http.get('/tenants'),
  mineModel: () => http.get('/tenants/mine/model'),
  switchModel: (businessModel: string) =>
    http.put('/tenants/mine/model', { businessModel }),
};

export const apiKeyApi = {
  list: () => http.get('/api-keys'),
  create: (data: any) => http.post('/api-keys', data),
  revoke: (id: string) => http.delete(`/api-keys/${id}`),
};

// ---------------------------------------------------------------- 审计/看板

export const auditApi = {
  list: (params?: any) => http.get('/audit-logs', params),
};

export const dashboardApi = {
  overview: (days?: number) => http.get('/dashboard/overview', { days }),
};

// ---------------------------------------------------------------- AI

export const aiApi = {
  proposals: (params?: any) => http.get('/ai/proposals', params),
  proposal: (id: string) => http.get(`/ai/proposals/${id}`),
  confirm: (id: string, oneTimeTicket: string) =>
    http.post(`/ai/proposals/${id}/confirm`, { oneTimeTicket }),
  reject: (id: string, reason?: string) =>
    http.post(`/ai/proposals/${id}/reject`, { reason }),
  sessions: () => http.get('/ai/sessions'),
  sessionMessages: (id: string) => http.get(`/ai/sessions/${id}/messages`),
  knowledge: () => http.get('/ai/knowledge'),
  createKnowledge: (data: any) => http.post('/ai/knowledge', data),
  searchKnowledge: (query: string, topK?: number) =>
    http.post('/ai/knowledge/search', { query, topK }),
};

/**
 * AI 对话：优先使用接入层 WebSocket 入口（JWT 鉴权 + 会话持久化 + Trace），
 * 不可用时回退到 Agent SSE 通道。
 */
export async function agentChat(
  message: string,
  sessionId: string,
  onEvent?: (type: string, data: any) => void,
): Promise<void> {
  const token = tokenStore.access;
  if (!token) throw new Error('未登录');

  const wsUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${
    location.host
  }/ws/ai-chat?token=${encodeURIComponent(token)}`;

  await new Promise<void>((resolve, reject) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      reject(e);
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      ws.close();
      reject(new Error('AI 对话超时'));
    }, 60000);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'chat', message, sessionId }));
    };
    ws.onmessage = (evt: MessageEvent) => {
      let msg: any;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      if (msg.type === 'chat:event') {
        onEvent?.(msg.event, msg.data);
        return;
      }
      if (msg.type === 'chat:ack') {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        ws.close();
        if (msg.code === 0) {
          onEvent?.('final', msg.data ?? {});
          resolve();
        } else {
          reject(new Error(msg.message ?? 'AI 对话失败'));
        }
        return;
      }
      if (msg.type === 'error') {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        ws.close();
        reject(new Error(msg.message ?? 'AI 对话失败'));
      }
    };
    ws.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(new Error('AI 对话连接失败'));
    };
    ws.onclose = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(new Error('AI 对话连接已关闭'));
    };
  }).catch(async () => {
    await agentChatStream(message, sessionId, onEvent);
  });
}

/** Agent 对话 SSE 降级通道（走 /agent 网关代理） */
export async function agentChatStream(
  message: string,
  sessionId: string,
  onEvent?: (type: string, data: any) => void,
): Promise<void> {
  const resp = await fetch('/agent/agent/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-internal-token': 'dev-internal-agent-token',
    },
    body: JSON.stringify({ message, sessionId }),
  });

  if (!resp.ok || !resp.body) {
    throw new Error('AI 对话请求失败');
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let type = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          type = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;
      try {
        const data = JSON.parse(dataLines.join('\n'));
        onEvent?.(type, data);
      } catch {
        /* 忽略非 JSON 心跳 */
      }
    }
  }
}

// ---------------------------------------------------------------- B2B

export const b2bApi = {
  lists: () => http.get('/b2b/lists'),
  createList: (data: any) => http.post('/b2b/lists', data),
  addToList: (listId: string, data: any) =>
    http.post(`/b2b/lists/${listId}/items`, data),
  removeListItem: (listId: string, itemId: string) =>
    http.delete(`/b2b/lists/${listId}/items/${itemId}`),
  repurchase: (listId: string) => http.post(`/b2b/lists/${listId}/repurchase`),
  configureCycle: (listId: string, data: any) =>
    http.put(`/b2b/lists/${listId}/cycle`, data),
  triggerCycle: (listId: string) => http.post(`/b2b/lists/${listId}/cycle/run`),
  batchImport: (data: any) => http.post('/b2b/batch-import', data),
  parseBatch: (text: string) => http.post('/b2b/batch-import/parse', { text }),
  importExcel: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return http.post('/b2b/batch-import/excel', fd);
  },
  inquiries: (params?: any) => http.get('/b2b/inquiries', params),
  createInquiry: (data: any) => http.post('/b2b/inquiries', data),
  quote: (data: any) => http.post('/b2b/quotations', data),
  compare: (id: string) => http.get(`/b2b/inquiries/${id}/compare`),
  convertQuotation: (quotationId: string, data?: any) =>
    http.post(`/b2b/quotations/${quotationId}/convert`, data ?? {}),
  invoices: () => http.get('/b2b/invoices'),
  applyInvoice: (data: any) => http.post('/b2b/invoices', data),
  issueInvoice: (id: string) => http.post(`/b2b/invoices/${id}/issue`),
  contracts: () => http.get('/b2b/contracts'),
  createContract: (data: any) => http.post('/b2b/contracts', data),
  signContract: (id: string) => http.post(`/b2b/contracts/${id}/sign`),
};

// ---------------------------------------------------------------- 对账结算

export const billingApi = {
  reconcile: (data: any) => http.post('/billing/reconciliations', data),
  reconciliations: (params?: any) => http.get('/billing/reconciliations', params),
  createSettlement: (data: any) => http.post('/billing/settlements', data),
  settlements: (params?: any) => http.get('/billing/settlements', params),
  confirmSettlement: (id: string) => http.post(`/billing/settlements/${id}/confirm`),
  paySettlement: (id: string) => http.post(`/billing/settlements/${id}/pay`),
};

// ---------------------------------------------------------------- 风控

export const riskApi = {
  blacklist: (params?: any) => http.get('/risk/blacklist', params),
  addBlacklist: (data: any) => http.post('/risk/blacklist', data),
  removeBlacklist: (id: string) => http.delete(`/risk/blacklist/${id}`),
  rules: () => http.get('/risk/rules'),
  createRule: (data: any) => http.post('/risk/rules', data),
  updateRule: (id: string, data: any) => http.put(`/risk/rules/${id}`, data),
  evaluate: (data: any) => http.post('/risk/evaluate', data),
  records: (params?: any) => http.get('/risk/records', params),
  auditRecord: (id: string, approved: boolean) =>
    http.post(`/risk/records/${id}/audit`, { approved }),
};

// ---------------------------------------------------------------- 商家

export const merchantApi = {
  apply: (data: any) => http.post('/merchants/apply', data),
  mine: () => http.get('/merchants/mine'),
  list: (params?: any) => http.get('/merchants', params),
  audit: (id: string, data: any) => http.post(`/merchants/${id}/audit`, data),
  workbench: (params?: any) => http.get('/merchants/workbench', params),
  orders: (params?: any) => http.get('/merchants/orders', params),
  products: (params?: any) => http.get('/merchants/products', params),
  changeProductStatus: (id: string, status: string) =>
    http.put(`/merchants/products/${id}/status`, { status }),
  shippable: (params?: any) => http.get('/merchants/shippable', params),
  ship: (id: string, data: any) => http.post(`/merchants/orders/${id}/ship`, data),
};

// ---------------------------------------------------------------- 开放平台

export const openPlatformApi = {
  dictionary: () => http.get('/open-apps/dictionary'),
  list: () => http.get('/open-apps'),
  detail: (id: string) => http.get(`/open-apps/${id}`),
  create: (data: any) => http.post('/open-apps', data),
  update: (id: string, data: any) => http.put(`/open-apps/${id}`, data),
  revoke: (id: string) => http.post(`/open-apps/${id}/revoke`),
  subscriptions: () => http.get('/webhook-subscriptions'),
  subscribe: (data: any) => http.post('/webhook-subscriptions', data),
  removeSubscription: (id: string) => http.delete(`/webhook-subscriptions/${id}`),
  deliveries: (params?: any) => http.get('/webhook-deliveries', params),
  retryDelivery: (id: string) => http.post(`/webhook-deliveries/${id}/retry`),
  logs: (params?: any) => http.get('/open-api-logs', params),
  dispatch: (data: any) => http.post('/open-events/dispatch', data),
};

// ---------------------------------------------------------------- 多币种与税费

export const currencyApi = {
  currencies: () => http.get('/currencies'),
  rates: (params?: any) => http.get('/currencies/rates', params),
  upsertRate: (data: any) => http.post('/currencies/rates', data),
  convert: (data: any) => http.post('/currencies/convert', data),
  taxRules: () => http.get('/currencies/tax-rules'),
  upsertTaxRule: (data: any) => http.post('/currencies/tax-rules', data),
  calculateTax: (data: any) => http.post('/currencies/tax/calculate', data),
};

// ---------------------------------------------------------------- 多级分账

export const splitApi = {
  list: (params?: any) => http.get('/billing/splits', params),
  create: (data: any) => http.post('/billing/splits', data),
  confirm: (data: { orderId: string }) => http.post('/billing/splits/confirm', data),
  rules: (params?: any) => http.get('/billing/split-rules', params),
  upsertRule: (data: any) => http.post('/billing/split-rules', data),
};

// ---------------------------------------------------------------- 库存预警

export const inventoryWarningApi = {
  list: (params?: any) => http.get('/inventory/warnings', params),
  summary: () => http.get('/inventory/warnings/summary'),
  replenishment: (params?: any) => http.get('/inventory/warnings/replenishment', params),
};

// ---------------------------------------------------------------- 通知偏好

export const notificationPreferenceApi = {
  list: () => http.get('/notifications/preferences'),
  templates: () => http.get('/notifications/preferences/templates'),
  update: (data: any) => http.put('/notifications/preferences', data),
};

// ---------------------------------------------------------------- 行为事件

export const behaviorApi = {
  track: (data: any) => http.post('/behavior/events', data),
  batch: (data: any) => http.post('/behavior/events/batch', data),
  recent: (params?: any) => http.get('/behavior/events/recent', params),
  stats: (params?: any) => http.get('/behavior/events/stats', params),
};
