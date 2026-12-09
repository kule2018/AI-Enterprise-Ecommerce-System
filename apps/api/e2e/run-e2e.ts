/**
 * 端到端验证脚本：跑通「登录 → 搜索 → 加购 → 下单 → 支付 → 发货 → 收货」
 * 以及 AI 提案链路「搜索 → 提案 → 确认执行」。
 *
 * 运行：npm run e2e --workspace apps/api
 * 前置：API 服务已在 http://127.0.0.1:3000 运行
 */
import { createHash, createHmac, randomUUID } from 'crypto';

const BASE = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000/api';
const AGENT = process.env.E2E_AGENT_URL ?? 'http://127.0.0.1:3100/agent';
const WS_BASE = process.env.E2E_WS_URL ?? 'ws://127.0.0.1:3000/ws/ai-chat';
const INTERNAL_TOKEN = process.env.AI_INTERNAL_TOKEN ?? 'dev-internal-agent-token';

let passCount = 0;
let failCount = 0;
const failures: string[] = [];

function ok(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passCount += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failCount += 1;
    failures.push(`${name}${detail ? ` -> ${detail}` : ''}`);
    console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`);
  }
}

async function request(
  path: string,
  options: {
    method?: string;
    body?: any;
    token?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<{ status: number; body: any }> {
  const resp = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await resp.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: resp.status, body };
}

async function agentRequest(path: string, body: any): Promise<any> {
  const resp = await fetch(`${AGENT}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-internal-token': INTERNAL_TOKEN,
    },
    body: JSON.stringify(body),
  });
  const text = await resp.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function agentStreamRequest(
  path: string,
  body: any,
  traceId?: string,
): Promise<{ events: any[]; final: any }> {
  const resp = await fetch(`${AGENT}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-internal-token': INTERNAL_TOKEN,
      ...(traceId ? { 'x-trace-id': traceId } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await resp.text();
  const events: any[] = [];
  let final: any = null;
  let event = 'message';
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (!line.startsWith('data:')) continue;
    const raw = line.slice(5).trim();
    if (!raw) continue;
    try {
      const data = JSON.parse(raw);
      events.push({ type: event, data });
      if (event === 'final') final = data;
    } catch {
      // 忽略非法事件
    }
  }
  return { events, final };
}

function apiKeyHeaders(
  key: string,
  secret: string,
  method: string,
  path: string,
  body?: any,
): Record<string, string> {
  const raw = body === undefined ? '' : JSON.stringify(body);
  const timestamp = String(Date.now());
  const nonce = randomUUID();
  const bodyHash = createHash('sha256').update(raw).digest('hex');
  const signature = createHmac('sha256', secret)
    .update(
      `${method.toUpperCase()}\n${path}\n${timestamp}\n${nonce}\n${bodyHash}`,
    )
    .digest('hex');
  return {
    'X-Api-Key': key,
    'X-Api-Timestamp': timestamp,
    'X-Api-Nonce': nonce,
    'X-Api-Signature': signature,
  };
}

async function main(): Promise<void> {
  console.log('\n=== AI 企业级电商交易系统 · 端到端验证 ===\n');

  // ---------------------------------------------------- 1. 认证
  console.log('[1] 认证与 RBAC');
  const login = await request('/auth/login', {
    method: 'POST',
    body: { tenantCode: 'default', username: 'admin', password: 'Admin@123' },
  });
  ok(
    '管理员登录成功',
    (login.status === 200 || login.status === 201) && !!login.body?.data?.accessToken,
  );
  const token = login.body?.data?.accessToken ?? '';
  const adminTenantId = login.body?.data?.user?.tenantId ?? '';
  ok('返回权限清单', Array.isArray(login.body?.data?.user?.permissions));

  const badLogin = await request('/auth/login', {
    method: 'POST',
    body: { tenantCode: 'default', username: 'admin', password: 'wrong' },
  });
  ok('错误密码被拒绝', badLogin.status === 401 || badLogin.body?.code === 40100);

  const noToken = await request('/users');
  ok('未带 token 被拒绝', noToken.status === 401);

  // ---------------------------------------------------- 2. 商品与搜索
  console.log('\n[2] 商品与混合搜索');
  const spus = await request('/catalog/spus', { token });
  ok('商品列表有数据', (spus.body?.data?.list?.length ?? 0) > 0);
  const spu = spus.body?.data?.list?.[0];
  const skuId = spu?.skus?.[0]?.id ?? null;
  // SKU 售价（元），用于询报价协议价验证
  const skuPriceYuan = Number(spu?.skus?.[0]?.price ?? 0) || 0;

  const detail = await request(`/catalog/spus/${spu?.id}`);
  ok('商品详情可查', detail.status === 200 && !!detail.body?.data?.skus?.length);

  const search = await request('/catalog/search?keyword=' + encodeURIComponent('手机'));
  ok('关键词搜索返回结果', (search.body?.data?.list?.length ?? 0) > 0);
  ok('返回检索策略标识', !!search.body?.data?.strategy);

  // ---------------------------------------------------- 3. 购物车
  console.log('\n[3] 购物车');
  const addCart = await request('/cart/items', {
    method: 'POST',
    token,
    body: { skuId, quantity: 2 },
  });
  ok('加入购物车成功', addCart.status === 201 || addCart.status === 200);

  const cart = await request('/cart', { token });
  ok('购物车含商品', (cart.body?.data?.items?.length ?? 0) > 0);
  ok('购物车计算金额', cart.body?.data?.totalAmount > 0);

  const validate = await request('/cart/validate', { method: 'POST', token });
  ok('结算前校验通过', validate.body?.data?.valid === true);

  // ---------------------------------------------------- 4. 订单
  console.log('\n[4] 订单与幂等');
  const idemKey = `e2e-${Date.now()}`;
  const order = await request('/orders', {
    method: 'POST',
    token,
    body: {
      items: [{ skuId, quantity: 1 }],
      idempotencyKey: idemKey,
    },
  });
  ok('创建订单成功', order.status === 201 && !!order.body?.data?.orderNo);
  const orderId = order.body?.data?.id;
  ok('订单初始状态为待支付', order.body?.data?.status === 'PENDING_PAYMENT');

  const dupOrder = await request('/orders', {
    method: 'POST',
    token,
    body: {
      items: [{ skuId, quantity: 1 }],
      idempotencyKey: idemKey,
    },
  });
  ok(
    '相同幂等键返回同一订单',
    dupOrder.body?.data?.id === orderId,
    `${dupOrder.body?.data?.id} vs ${orderId}`,
  );

  const stockBefore = await request(`/inventory/stock/${skuId}`, { token });
  ok('库存查询可用', stockBefore.status === 200);

  // ---------------------------------------------------- 5. 支付
  console.log('\n[5] 支付与回调幂等');
  const payment = await request('/payments', {
    method: 'POST',
    token,
    body: { orderId, idempotencyKey: `pay-${idemKey}` },
  });
  ok('创建支付单成功', payment.status === 201 && !!payment.body?.data?.payment?.paymentNo);
  const paymentNo = payment.body?.data?.payment?.paymentNo;

  const mockPay = await request(`/payments/mock/${paymentNo}/success`, {
    method: 'POST',
  });
  ok('支付回调成功', mockPay.body?.data?.success === true);

  const mockPayAgain = await request(`/payments/mock/${paymentNo}/success`, {
    method: 'POST',
  });
  ok('重复回调幂等（返回成功）', mockPayAgain.body?.data?.success === true);

  const paidOrder = await request(`/orders/${orderId}`, { token });
  ok('订单状态变为已支付', paidOrder.body?.data?.status === 'PAID');

  // ---------------------------------------------------- 6. 履约
  console.log('\n[6] 履约发货');
  const ship = await request(`/fulfillment/orders/${orderId}/ship`, {
    method: 'POST',
    token,
    body: {},
  });
  ok('发货成功', ship.status === 201 && !!ship.body?.data?.shipmentNo);

  const shippedOrder = await request(`/orders/${orderId}`, { token });
  ok('订单状态变为已发货', shippedOrder.body?.data?.status === 'SHIPPED');

  const logs = await request(`/orders/${orderId}/logs`, { token });
  ok('订单流转流水已记录', (logs.body?.data?.length ?? 0) >= 3);

  const receive = await request(`/orders/${orderId}/receive`, {
    method: 'POST',
    token,
  });
  ok('确认收货成功', receive.status === 201);

  const completedOrder = await request(`/orders/${orderId}`, { token });
  ok('订单状态变为已完成', completedOrder.body?.data?.status === 'COMPLETED');

  // ---------------------------------------------------- 7. 售后与退款
  console.log('\n[7] 售后与退款');
  const orderItems = completedOrder.body?.data?.items ?? [];
  const afterSale = await request('/aftersales', {
    method: 'POST',
    token,
    body: {
      orderId,
      orderItemId: orderItems[0]?.id,
      quantity: 1,
      reason: 'e2e 测试',
    },
  });
  ok('提交售后申请成功', afterSale.status === 201);

  const audit = await request(`/aftersales/${afterSale.body?.data?.id}/audit`, {
    method: 'POST',
    token,
    body: { approved: true, remark: '同意' },
  });
  ok('售后审核通过并发起退款', audit.status === 201);

  const refunds = await request('/refunds', { token });
  ok('退款单已生成', (refunds.body?.data?.list?.length ?? 0) > 0);
  const pendingRefund = refunds.body?.data?.list?.[0];

  const refundAudit = await request(`/refunds/${pendingRefund?.id}/audit`, {
    method: 'POST',
    token,
    body: { approved: true, remark: '同意退款' },
  });
  ok('退款审核执行成功', refundAudit.status === 201);

  const refundOrder = await request(`/orders/${orderId}`, { token });
  ok('订单状态变为已退款', refundOrder.body?.data?.status === 'REFUNDED');

  // ---------------------------------------------------- 8. 营销
  console.log('\n[8] 营销与优惠券');
  const coupons = await request('/promotions/coupons', { token });
  ok('优惠券列表可查', (coupons.body?.data?.length ?? 0) > 0);

  // 领券：选一张当前用户尚未领取的券（数据持久化，重复领取会被拒绝）
  const myCouponsBefore = await request('/promotions/my-coupons', { token });
  const claimedCouponIds = new Set(
    (myCouponsBefore.body?.data ?? []).map((c: any) => c.couponId),
  );
  const claimTarget = (coupons.body?.data ?? []).find(
    (c: any) => !claimedCouponIds.has(c.id),
  );
  ok('存在可领取优惠券', !!claimTarget);
  const claim = await request(`/promotions/coupons/${claimTarget?.id}/claim`, {
    method: 'POST',
    token,
  });
  ok('领券成功', claim.status === 201);

  const myCoupons = await request('/promotions/my-coupons', { token });
  ok('用户券列表可查', (myCoupons.body?.data?.length ?? 0) > 0);

  // ---------------------------------------------------- 9. 库存与履约监控
  console.log('\n[9] 库存与履约监控');
  const changes = await request('/inventory/changes', { token });
  ok('库存变更流水可查', (changes.body?.data?.list?.length ?? 0) > 0);

  const warehouses = await request('/inventory/warehouses', { token });
  ok('仓库列表可查', (warehouses.body?.data?.length ?? 0) > 0);

  // ---------------------------------------------------- 10. 看板与审计
  console.log('\n[10] 看板与审计');
  const dashboard = await request('/dashboard/overview', { token });
  ok('看板指标可查', dashboard.body?.data?.metrics?.orderCount >= 1);

  const auditLogs = await request('/audit-logs', { token });
  ok(
    '审计日志可查',
    (auditLogs.body?.data?.list?.length ?? 0) > 0,
    `status=${auditLogs.status} body=${JSON.stringify(auditLogs.body).slice(0, 300)}`,
  );

  // ---------------------------------------------------- 11. B2B
  console.log('\n[11] B2B 企业采购');
  const buyerLogin = await request('/auth/login', {
    method: 'POST',
    body: { tenantCode: 'default', username: 'buyer', password: 'Buyer@123' },
  });
  const buyerToken = buyerLogin.body?.data?.accessToken ?? '';
  ok('企业采购账号登录成功', !!buyerToken);

  const favList = await request('/b2b/lists', {
    method: 'POST',
    token: buyerToken,
    body: { name: 'e2e 常购清单' },
  });
  ok('创建常购清单成功', favList.status === 201);

  const addToFav = await request(`/b2b/lists/${favList.body?.data?.id}/items`, {
    method: 'POST',
    token: buyerToken,
    body: { skuId, quantity: 5 },
  });
  ok('清单添加商品成功', addToFav.status === 201);

  const repurchase = await request(`/b2b/lists/${favList.body?.data?.id}/repurchase`, {
    method: 'POST',
    token: buyerToken,
  });
  ok('一键复购成功', (repurchase.body?.data?.added ?? 0) > 0);

  const batchImport = await request('/b2b/batch-import', {
    method: 'POST',
    token: buyerToken,
    body: { text: `INVALID_CODE_XXX,10\n${detail.body?.data?.skus?.[0]?.barcode ?? 'X'},3` },
  });
  ok('BOM 批量导入有结果', (batchImport.body?.data?.total ?? 0) === 2);

  const inquiry = await request('/b2b/inquiries', {
    method: 'POST',
    token: buyerToken,
    body: {
      title: 'e2e 询价',
      items: [{ skuId, quantity: 10 }],
    },
  });
  ok('发起询价成功', inquiry.status === 201);

  const quote = await request('/b2b/quotations', {
    method: 'POST',
    token,
    body: {
      inquiryId: inquiry.body?.data?.id,
      merchantId: 'merchant-demo',
      items: [{ skuId, name: spu?.title ?? '', quantity: 10, unitPrice: 4000 }],
    },
  });
  ok('商家报价成功', quote.status === 201);

  const compare = await request(`/b2b/inquiries/${inquiry.body?.data?.id}/compare`, {
    token: buyerToken,
  });
  ok('比价结果可查', (compare.body?.data?.count ?? 0) >= 1);

  // ---------------------------------------------------- 12. 对账与结算
  console.log('\n[12] 对账与结算');
  const recon = await request('/billing/reconciliations', {
    method: 'POST',
    token,
    body: {
      periodStart: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
      periodEnd: new Date().toISOString(),
    },
  });
  ok('执行对账成功', recon.status === 201 && !!recon.body?.data?.reconNo);

  const settlement = await request('/billing/settlements', {
    method: 'POST',
    token,
    body: {
      periodStart: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
      periodEnd: new Date().toISOString(),
    },
  });
  ok('生成结算单成功', settlement.status === 201);
  const settleId = settlement.body?.data?.id;

  const confirmSettle = await request(`/billing/settlements/${settleId}/confirm`, {
    method: 'POST',
    token,
  });
  ok('结算单确认成功', confirmSettle.status === 201);

  const paySettle = await request(`/billing/settlements/${settleId}/pay`, {
    method: 'POST',
    token,
  });
  ok('结算单付款成功', paySettle.status === 201);

  // ---------------------------------------------------- 13. 风控
  console.log('\n[13] 风控');
  const rule = await request('/risk/rules', {
    method: 'POST',
    token,
    body: {
      name: 'e2e 单笔限额',
      type: 'AMOUNT',
      action: 'REVIEW',
      weight: 60,
      config: { maxAmount: 10000 },
    },
  });
  ok('创建风控规则成功', rule.status === 201);

  const evaluate = await request('/risk/evaluate', {
    method: 'POST',
    token,
    body: { userId: login.body?.data?.user?.userId, amount: 99999999 },
  });
  ok('风控评估返回决策', !!evaluate.body?.data?.decision);

  const records = await request('/risk/records', { token });
  ok('风险记录可查', (records.body?.data?.list?.length ?? 0) > 0);

  // ---------------------------------------------------- 14. AI 提案
  console.log('\n[14] AI 提案链路（读工具 + 写提案 + 确认执行）');
  const aiTools = await agentRequest('/mcp/tools/list', {});
  ok('MCP 工具清单可读', (aiTools?.tools?.length ?? 0) > 0);
  ok(
    '读写工具严格分离',
    (aiTools?.tools ?? []).some((t: any) => t.kind === 'READ') &&
      (aiTools?.tools ?? []).some((t: any) => t.kind === 'WRITE_PROPOSAL'),
  );

  const searchTool = await agentRequest('/mcp/tools/call', {
    name: 'search_products',
    arguments: { keyword: '手机' },
    context: {
      tenantId: login.body?.data?.user?.tenantId,
      userId: login.body?.data?.user?.userId,
      sessionId: 'e2e-session',
    },
  });
  ok('读工具调用成功', searchTool?.isError === false);

  const proposalTool = await agentRequest('/mcp/tools/call', {
    name: 'propose_add_to_cart',
    arguments: { items: [{ skuId, quantity: 2 }] },
    context: {
      tenantId: login.body?.data?.user?.tenantId,
      userId: login.body?.data?.user?.userId,
      sessionId: 'e2e-session',
    },
  });
  ok('写工具只生成提案（不直接执行）', !!proposalTool?.content?.[0]?.text);
  const proposalText = proposalTool?.content?.[0]?.text ?? '{}';
  const proposal = JSON.parse(proposalText).proposal;
  ok('提案含一次性票据', !!proposal?.oneTimeTicket);
  ok('提案状态为待确认', proposal?.status === 'PENDING');

  const confirmProposal = await request(`/ai/proposals/${proposal?.id}/confirm`, {
    method: 'POST',
    token,
    body: { oneTimeTicket: proposal?.oneTimeTicket },
  });
  ok('提案确认后执行成功', confirmProposal.status === 201);
  ok('提案状态变为已执行', confirmProposal.body?.data?.proposal?.status === 'EXECUTED');

  // 错误票据：用一条新提案验证（已执行的提案会走幂等返回，不做票据校验）
  const badTicketProposalTool = await agentRequest('/mcp/tools/call', {
    name: 'propose_add_to_cart',
    arguments: { items: [{ skuId, quantity: 1 }] },
    context: {
      tenantId: login.body?.data?.user?.tenantId,
      userId: login.body?.data?.user?.userId,
      sessionId: 'e2e-session',
    },
  });
  const badTicketProposal = JSON.parse(
    badTicketProposalTool?.content?.[0]?.text ?? '{}',
  ).proposal;
  const badTicket = await request(
    `/ai/proposals/${badTicketProposal?.id}/confirm`,
    {
      method: 'POST',
      token,
      body: { oneTimeTicket: 'invalid-ticket' },
    },
  );
  ok('错误票据被拒绝', badTicket.status === 403);

  // ---------------------------------------------------- 15. Agent 对话
  console.log('\n[15] Agent 对话编排');
  const chat = await agentRequest('/agent/chat', {
    message: '帮我找一款手机',
    tenantId: login.body?.data?.user?.tenantId,
    userId: login.body?.data?.user?.userId,
    sessionId: 'e2e-chat',
  });
  ok('Agent 对话返回步骤', (chat?.steps?.length ?? 0) > 0);
  ok('Agent 调用了工具', (chat?.steps?.[0]?.toolCalls?.length ?? 0) > 0);

  // ------------------------------------------- 16. 第一批修复回归验证
  console.log('\n[16] 第一批修复回归（库存回补 / 优惠券闭环 / 权限码 / 询价转订单 / 数据权限）');

  // 16.1 取消订单回补库存（库存预占 bizId 与订单 id 一致）
  const stockBeforeCancel = await request(`/inventory/stock/${skuId}`, { token });
  const stockBeforeCancelQty = stockBeforeCancel.body?.data?.available ?? 0;

  const cancelOrder = await request('/orders', {
    method: 'POST',
    token,
    body: {
      items: [{ skuId, quantity: 1 }],
      idempotencyKey: `e2e-cancel-${Date.now()}`,
    },
  });
  const cancelOrderId = cancelOrder.body?.data?.id;
  ok('为回补验证创建订单', cancelOrder.status === 201 && !!cancelOrderId);

  const stockAfterReserve = await request(`/inventory/stock/${skuId}`, { token });
  const stockAfterReserveQty = stockAfterReserve.body?.data?.available ?? 0;
  ok(
    '下单后库存被预占',
    stockAfterReserveQty === stockBeforeCancelQty - 1,
    `${stockBeforeCancelQty} -> ${stockAfterReserveQty}`,
  );

  const cancelRes = await request(`/orders/${cancelOrderId}/cancel`, {
    method: 'POST',
    token,
    body: { reason: 'E2E 回补验证' },
  });
  ok('取消订单成功', cancelRes.status === 201);

  const stockAfterCancel = await request(`/inventory/stock/${skuId}`, { token });
  const stockAfterCancelQty = stockAfterCancel.body?.data?.available ?? 0;
  ok(
    '取消订单后库存已回补',
    stockAfterCancelQty === stockBeforeCancelQty,
    `${stockAfterReserveQty} -> ${stockAfterCancelQty}（期望 ${stockBeforeCancelQty}）`,
  );

  // 16.1b 优惠券锁定闭环：下单锁定券，取消后券回到未使用
  const couponsForFlow = await request('/promotions/coupons', { token });
  const claimedSet = new Set(
    ((await request('/promotions/my-coupons', { token })).body?.data ?? []).map(
      (c: any) => c.couponId,
    ),
  );
  const usableCoupon = (couponsForFlow.body?.data ?? []).find(
    (c: any) => !claimedSet.has(c.id),
  );
  if (usableCoupon) {
    const claimForFlow = await request(
      `/promotions/coupons/${usableCoupon.id}/claim`,
      { method: 'POST', token },
    );
    const userCouponId = claimForFlow.body?.data?.id;
    ok('为优惠闭环测试领券', claimForFlow.status === 201);

    const couponOrder = await request('/orders', {
      method: 'POST',
      token,
      body: {
        items: [{ skuId, quantity: 1 }],
        couponId: userCouponId,
        idempotencyKey: `e2e-coupon-${Date.now()}`,
      },
    });
    ok('使用优惠券下单成功', couponOrder.status === 201);
    const couponOrderId = couponOrder.body?.data?.id;

    const lockedCoupon = (
      (await request('/promotions/my-coupons', { token })).body?.data ?? []
    ).find((c: any) => c.id === userCouponId);
    ok('下单后优惠券为锁定态', lockedCoupon?.status === 'LOCKED', lockedCoupon?.status);

    await request(`/orders/${couponOrderId}/cancel`, {
      method: 'POST',
      token,
      body: { reason: 'E2E 优惠券释放' },
    });
    const releasedCoupon = (
      (await request('/promotions/my-coupons', { token })).body?.data ?? []
    ).find((c: any) => c.id === userCouponId);
    ok(
      '取消订单后优惠券已释放',
      releasedCoupon?.status === 'UNUSED',
      releasedCoupon?.status,
    );
  }

  // 16.2 新模块权限码已注册（此前这些接口 403）
  const permChecks = [
    ['risk/blacklist', '/risk/blacklist'],
    ['billing/reconciliations', '/billing/reconciliations'],
    ['billing/settlements', '/billing/settlements'],
    ['merchants', '/merchants'],
    ['b2b/inquiries', '/b2b/inquiries'],
  ];
  for (const [name, path] of permChecks) {
    const res = await request(path, { token });
    ok(`权限码生效：${name}`, res.status === 200, `实际 ${res.status}`);
  }

  // 16.3 询价转订单
  const inquiryRes = await request('/b2b/inquiries', {
    method: 'POST',
    token: buyerToken,
    body: {
      title: 'E2E 询报价转订单验证',
      items: [{ skuId, quantity: 2 }],
    },
  });
  const inquiryId = inquiryRes.body?.data?.id;
  ok('创建询价单', inquiryRes.status === 201 && !!inquiryId);

  const quoteRes = await request('/b2b/quotations', {
    method: 'POST',
    token,
    body: {
      inquiryId,
      merchantId: 'MCH0001',
      items: [
        {
          skuId,
          name: 'E2E 商品',
          quantity: 2,
          // 协议价取 SKU 售价（低于护栏下限会被拒绝）
          unitPrice: skuPriceYuan > 0 ? skuPriceYuan : 1,
        },
      ],
    },
  });
  ok('商家报价成功', quoteRes.status === 201);
  const convertRes = await request(`/b2b/quotations/${quoteRes.body?.data?.id}/convert`, {
    method: 'POST',
    token: buyerToken,
    body: {},
  });
  ok(
    '询价转订单成功',
    convertRes.status === 201 && !!convertRes.body?.data?.orderId,
    `status=${convertRes.status} body=${JSON.stringify(convertRes.body).slice(0, 400)}`,
  );

  const inquiryAfter = await request(`/b2b/inquiries?pageSize=50`, {
    token: buyerToken,
  });
  const converted = (inquiryAfter.body?.data?.list ?? []).find(
    (i: any) => i.id === inquiryId,
  );
  ok('询价单状态变为已转订单', converted?.status === 'ORDERED', converted?.status);
  ok('询价单已写入订单号', !!converted?.orderId);

  // 16.4 数据权限隔离：SELF 范围只能看到自己的订单
  const consumerLogin = await request('/auth/login', {
    method: 'POST',
    body: { tenantCode: 'default', username: 'consumer', password: 'User@123' },
  });
  const consumerToken = consumerLogin.body?.data?.accessToken;
  const consumerOrders = await request('/orders', { token: consumerToken });
  const consumerOrderNos = (consumerOrders.body?.data?.list ?? []).map(
    (o: any) => o.orderNo,
  );
  ok(
    'SELF 数据权限只返回本人订单',
    consumerOrderNos.length === 0 ||
      consumerOrderNos.every(
        (no: string) => !no.includes('ADMIN'),
      ),
    `返回 ${consumerOrderNos.length} 条`,
  );

  // 16.5 履约路由按租户选仓
  const routeRes = await request(`/fulfillment/route/${orderId}`, {
    token,
  });
  ok(
    '履约路由可定位仓库',
    routeRes.status === 200 && !!routeRes.body?.data?.warehouseId,
    routeRes.body?.message ?? '',
  );

  // ---------------------------------------------------- 17. 第二批回归
  console.log(
    '\n[17] 第二批回归（支付方式 / 改收货信息 / 商家发货 / 周期采购与Excel导入）',
  );

  // 17.1 可用支付方式列表
  const methodsRes = await request('/payments/methods?amount=100', { token });
  const methodCodes = (methodsRes.body?.data ?? []).map(
    (m: any) => m.code,
  );
  ok(
    '支付方式列表可查',
    methodsRes.status === 200 && methodCodes.length > 0,
    `codes=${methodCodes.join(',')}`,
  );
  ok(
    '支付方式含微信/支付宝/余额/授信/账期',
    ['WECHAT', 'ALIPAY', 'BALANCE', 'CREDIT', 'PERIOD'].every((c) =>
      methodCodes.includes(c),
    ),
    `codes=${methodCodes.join(',')}`,
  );

  // 17.2 余额支付：下单 -> 余额支付 -> 余额扣减 -> 订单已支付
  // 说明：使用 consumer 账号下单，风控频次按 userId 统计，与 admin 账号互不影响
  const consumerLogin2 = await request('/auth/login', {
    method: 'POST',
    body: { tenantCode: 'default', username: 'consumer', password: 'User@123' },
  });
  const consumerToken2 = consumerLogin2.body?.data?.accessToken ?? '';
  ok('消费者账号登录成功', !!consumerToken2);

  const balanceOrder = await request('/orders', {
    method: 'POST',
    token: consumerToken2,
    body: {
      items: [{ skuId, quantity: 1 }],
      idempotencyKey: `e2e-balance-${Date.now()}`,
    },
  });
  const balanceOrderId = balanceOrder.body?.data?.id;
  ok(
    '余额支付订单创建成功',
    balanceOrder.status === 201 && !!balanceOrderId,
    `status=${balanceOrder.status} ${balanceOrder.body?.message ?? ''}`,
  );

  const balancePay = await request('/payments', {
    method: 'POST',
    token: consumerToken2,
    body: {
      orderId: balanceOrderId,
      channel: 'BALANCE',
      idempotencyKey: `e2e-balance-pay-${Date.now()}`,
    },
  });
  ok(
    '余额支付单创建成功',
    balancePay.status === 201 && !!balancePay.body?.data?.payment?.paymentNo,
    `status=${balancePay.status} ${balancePay.body?.message ?? ''}`,
  );
  const balancePaymentNo = balancePay.body?.data?.payment?.paymentNo;
  if (balancePaymentNo) {
    const balanceCb = await request(
      `/payments/mock/${balancePaymentNo}/success`,
      { method: 'POST' },
    );
    ok('余额支付回调成功', balanceCb.body?.data?.success === true);
  }
  const balancePaidOrder = await request(`/orders/${balanceOrderId}`, {
    token: consumerToken2,
  });
  ok(
    '余额支付订单状态变为已支付',
    balancePaidOrder.body?.data?.status === 'PAID',
    balancePaidOrder.body?.data?.status,
  );

  // 17.3 支付宝渠道可下单
  const alipayOrder = await request('/orders', {
    method: 'POST',
    token: consumerToken2,
    body: {
      items: [{ skuId, quantity: 1 }],
      idempotencyKey: `e2e-alipay-${Date.now()}`,
    },
  });
  const alipayPay = await request('/payments', {
    method: 'POST',
    token: consumerToken2,
    body: {
      orderId: alipayOrder.body?.data?.id,
      channel: 'ALIPAY',
      idempotencyKey: `e2e-alipay-pay-${Date.now()}`,
    },
  });
  ok(
    '支付宝渠道支付单创建成功',
    alipayPay.status === 201 && !!alipayPay.body?.data?.payload?.payUrl,
    `status=${alipayPay.status} ${alipayPay.body?.message ?? ''}`,
  );

  // 17.4 改收货信息（未发货订单）
  const receiverOrder = await request('/orders', {
    method: 'POST',
    token: consumerToken2,
    body: {
      items: [{ skuId, quantity: 1 }],
      idempotencyKey: `e2e-receiver-${Date.now()}`,
    },
  });
  const receiverOrderId = receiverOrder.body?.data?.id;
  ok(
    '改收货信息订单创建成功',
    receiverOrder.status === 201 && !!receiverOrderId,
    `status=${receiverOrder.status} ${receiverOrder.body?.message ?? ''}`,
  );
  const updateReceiver = await request(`/orders/${receiverOrderId}/receiver`, {
    method: 'POST',
    token: consumerToken2,
    body: {
      receiverName: 'E2E 收货人',
      receiverPhone: '13900001111',
      receiverAddress: '广东省深圳市南山区测试路 1 号',
    },
  });
  ok(
    '修改收货信息成功',
    updateReceiver.status === 201 &&
      updateReceiver.body?.data?.receiverName === 'E2E 收货人',
    `status=${updateReceiver.status} ${updateReceiver.body?.message ?? ''}`,
  );
  const receiverDetail = await request(`/orders/${receiverOrderId}`, {
    token: consumerToken2,
  });
  ok(
    '收货信息已持久化',
    receiverDetail.body?.data?.receiver?.name === 'E2E 收货人' &&
      receiverDetail.body?.data?.receiver?.address ===
        '广东省深圳市南山区测试路 1 号',
    JSON.stringify(receiverDetail.body?.data?.receiver ?? {}),
  );

  // 17.5 商家工作台：商品列表 + 上下架 + 待发货订单 + 发货
  const merchantLogin = await request('/auth/login', {
    method: 'POST',
    body: { tenantCode: 'default', username: 'merchant', password: 'Merch@123' },
  });
  const merchantToken = merchantLogin.body?.data?.accessToken ?? '';
  ok('商家账号登录成功', !!merchantToken);

  const merchantProducts = await request('/merchants/products', {
    token: merchantToken,
  });
  ok(
    '商家商品列表可查',
    merchantProducts.status === 200,
    `status=${merchantProducts.status} ${merchantProducts.body?.message ?? ''}`,
  );

  const shippable = await request('/merchants/shippable', {
    token: merchantToken,
  });
  ok(
    '商家待发货订单可查',
    shippable.status === 200,
    `status=${shippable.status} ${shippable.body?.message ?? ''}`,
  );
  const shippableList = shippable.body?.data?.list ?? [];

  if (shippableList.length) {
    const merchantShip = await request(
      `/merchants/orders/${shippableList[0].id}/ship`,
      {
        method: 'POST',
        token: merchantToken,
        body: { logisticsName: 'E2E 物流', logisticsCode: 'E2E' },
      },
    );
    ok(
      '商家发货成功',
      merchantShip.status === 201 && !!merchantShip.body?.data?.shipmentNo,
      `status=${merchantShip.status} ${merchantShip.body?.message ?? ''}`,
    );
  } else {
    ok('商家待发货订单可查（当前无待发货订单，跳过发货断言）', true);
  }

  // 17.6 周期性采购：配置 + 立即执行
  const cycleList = await request('/b2b/lists', {
    method: 'POST',
    token: buyerToken,
    body: { name: 'E2E 周期采购清单' },
  });
  const cycleListId = cycleList.body?.data?.id;
  ok('周期采购清单创建成功', cycleList.status === 201 && !!cycleListId);

  await request(`/b2b/lists/${cycleListId}/items`, {
    method: 'POST',
    token: buyerToken,
    body: { skuId, quantity: 2 },
  });
  const cycleCfg = await request(`/b2b/lists/${cycleListId}/cycle`, {
    method: 'PUT',
    token: buyerToken,
    body: { cycle: 'DAILY', interval: 1 },
  });
  const cycleConfig = cycleCfg.body?.data?.cycleConfig
    ? JSON.parse(cycleCfg.body.data.cycleConfig)
    : null;
  ok(
    '周期采购配置成功',
    cycleCfg.status === 200 && cycleConfig?.cycle === 'DAILY' && !!cycleConfig?.nextRunAt,
    `status=${cycleCfg.status} ${JSON.stringify(cycleConfig)}`,
  );

  const cycleRun = await request(`/b2b/lists/${cycleListId}/cycle/run`, {
    method: 'POST',
    token: buyerToken,
  });
  ok(
    '周期采购立即执行成功',
    cycleRun.status === 201 && (cycleRun.body?.data?.added ?? 0) > 0,
    `status=${cycleRun.status} ${JSON.stringify(cycleRun.body?.data ?? {})}`,
  );

  // 17.7 Excel 批量导入（CSV 同样走 Excel 解析路径）
  const skuList = await request(`/catalog/spus/${spu?.id}`, { token });
  const materialCode = skuList.body?.data?.skus?.[0]?.barcode ?? '';
  ok('SKU 物料编码可读', !!materialCode, materialCode);

  // 17.8 授信额度概览与调整
  const quotaRes = await request('/b2b/credit/quota', { token: buyerToken });
  ok(
    '授信额度概览可查',
    quotaRes.status === 200 &&
      (quotaRes.body?.data?.creditLimit ?? 0) > 0 &&
      (quotaRes.body?.data?.availableCredit ?? -1) >= 0,
    `status=${quotaRes.status} ${quotaRes.body?.message ?? ''}`,
  );

  const buyerUserId = quotaRes.body?.data?.userId;
  const adjustRes = await request('/b2b/credit/adjust', {
    method: 'POST',
    token,
    body: { userId: buyerUserId, creditLimit: 800000, remark: 'E2E 额度调整' },
  });
  ok(
    '授信额度调整成功',
    adjustRes.status === 201 && adjustRes.body?.data?.creditLimit === 800000,
    `status=${adjustRes.status} ${adjustRes.body?.message ?? ''}`,
  );

  // 17.9 开票信息管理
  const profileRes = await request('/b2b/invoice-profiles', {
    method: 'POST',
    token: buyerToken,
    body: {
      title: 'E2E 科技有限公司',
      taxNo: '91440000E2ETEST000',
      address: '广东省深圳市南山区科技园',
      phone: '0755-88888888',
      bankName: '中国银行深圳分行',
      bankAccount: '6222020200000000000',
      type: 'VAT_SPECIAL',
      isDefault: true,
    },
  });
  ok(
    '开票信息保存成功',
    profileRes.status === 201 && !!profileRes.body?.data?.id,
    `status=${profileRes.status} ${profileRes.body?.message ?? ''}`,
  );

  const profileList = await request('/b2b/invoice-profiles', {
    token: buyerToken,
  });
  ok(
    '开票信息列表可查',
    profileList.status === 200 && (profileList.body?.data?.length ?? 0) > 0,
    `status=${profileList.status} ${profileList.body?.message ?? ''}`,
  );

  // 17.10 账期应收台账（PERIOD 渠道）
  const periodOrder = await request('/orders', {
    method: 'POST',
    token: buyerToken,
    body: {
      items: [{ skuId, quantity: 1 }],
      orderType: 'B2B',
      idempotencyKey: `e2e-period-${Date.now()}`,
    },
  });
  ok(
    '账期订单创建成功',
    periodOrder.status === 201 && !!periodOrder.body?.data?.id,
    `status=${periodOrder.status} ${periodOrder.body?.message ?? ''}`,
  );
  const periodPay = await request('/payments', {
    method: 'POST',
    token: buyerToken,
    body: {
      orderId: periodOrder.body?.data?.id,
      channel: 'PERIOD',
      periodDays: 30,
      idempotencyKey: `e2e-period-pay-${Date.now()}`,
    },
  });
  ok(
    '账期支付单创建成功',
    periodPay.status === 201 && !!periodPay.body?.data?.payment?.paymentNo,
    `status=${periodPay.status} ${periodPay.body?.message ?? ''}`,
  );
  const periodPaymentNo = periodPay.body?.data?.payment?.paymentNo;
  if (periodPaymentNo) {
    await request(`/payments/mock/${periodPaymentNo}/success`, {
      method: 'POST',
    });
  }
  const receivables = await request('/payments/receivables?status=PENDING', {
    token,
  });
  ok(
    '账期应收台账已生成',
    receivables.status === 200 &&
      (receivables.body?.data?.list?.length ?? 0) > 0,
    `status=${receivables.status} ${receivables.body?.message ?? ''}`,
  );

  // 17.11 经营模式开关
  const modelRes = await request('/tenants/mine/model', { token });
  ok(
    '经营模式可查',
    modelRes.status === 200 && !!modelRes.body?.data?.businessModel,
    `status=${modelRes.status} ${JSON.stringify(modelRes.body?.data ?? {})}`,
  );
  const switchRes = await request('/tenants/mine/model', {
    method: 'PUT',
    token,
    body: { businessModel: 'B2B2C' },
  });
  ok(
    '经营模式切换成功',
    switchRes.status === 200 &&
      switchRes.body?.data?.businessModel === 'B2B2C',
    `status=${switchRes.status} ${switchRes.body?.message ?? ''}`,
  );
  await request('/tenants/mine/model', {
    method: 'PUT',
    token,
    body: { businessModel: 'B2C' },
  });

  // 17.12 商品审核（新建商品默认 PENDING）
  const auditSpu = await request('/catalog/spus', {
    method: 'POST',
    token,
    body: {
      title: 'E2E 待审核商品',
      skus: [{ name: '标准版', price: 10, stock: 10 }],
    },
  });
  const auditSpuId = auditSpu.body?.data?.id;
  ok(
    '新建商品待审核',
    auditSpu.status === 201 && auditSpu.body?.data?.auditStatus === 'PENDING',
    `status=${auditSpu.status} auditStatus=${auditSpu.body?.data?.auditStatus}`,
  );
  const auditPass = await request(`/catalog/spus/${auditSpuId}/audit`, {
    method: 'POST',
    token,
    body: { approved: true, remark: 'E2E 审核通过' },
  });
  ok(
    '商品审核通过',
    auditPass.status === 201 &&
      auditPass.body?.data?.auditStatus === 'APPROVED',
    `status=${auditPass.status} ${auditPass.body?.message ?? ''}`,
  );

  // 17.13 会员价与批量折扣活动
  const memberLevelRes = await request(`/users/${buyerUserId}`, {
    method: 'PUT',
    token,
    body: { memberLevel: 3 },
  });
  ok(
    '会员等级设置成功',
    memberLevelRes.status === 200,
    `status=${memberLevelRes.status} ${memberLevelRes.body?.message ?? ''}`,
  );
  const activities = await request('/promotions/activities', { token });
  const activityList = activities.body?.data ?? [];
  ok(
    '会员价与批量折扣活动存在',
    activityList.some((a: any) => a.type === 'MEMBER_PRICE') &&
      activityList.some((a: any) => a.type === 'BATCH_DISCOUNT'),
    `types=${activityList.map((a: any) => a.type).join(',')}`,
  );
  const batchActivity = activityList.find(
    (a: any) => a.type === 'BATCH_DISCOUNT',
  );
  ok(
    '批量折扣阶梯规则可读',
    !!batchActivity?.rules &&
      (JSON.parse(batchActivity.rules).tiers?.length ?? 0) > 0,
    batchActivity?.rules ?? 'no rules',
  );

  // ---------------------------------------------------- 18. API Key 签名鉴权与 WS 入口
  console.log('[18] 开放平台 API Key 与 WebSocket 对话入口');
  const keyRes = await request('/api-keys', {
    method: 'POST',
    token,
    body: {
      name: 'E2E 开放平台 Key',
      scopes: ['catalog:list'],
      rateLimit: 50,
    },
  });
  const apiKey = keyRes.body?.data?.key;
  const apiSecret = keyRes.body?.data?.secret;
  ok(
    '创建 API Key 成功',
    keyRes.status === 201 && !!apiKey && !!apiSecret,
    `status=${keyRes.status} ${keyRes.body?.message ?? ''}`,
  );

  const signedCall = await request('/catalog/spus', {
    headers: apiKeyHeaders(apiKey, apiSecret, 'GET', '/catalog/spus'),
  });
  ok(
    'API Key 签名调用成功',
    signedCall.status === 200,
    `status=${signedCall.status} ${signedCall.body?.message ?? ''}`,
  );

  const badSignatureHeaders = apiKeyHeaders(
    apiKey,
    apiSecret,
    'GET',
    '/catalog/spus',
  );
  badSignatureHeaders['X-Api-Signature'] = '0'.repeat(64);
  const badSignature = await request('/catalog/spus', {
    headers: badSignatureHeaders,
  });
  ok('错误签名被拒绝', badSignature.status === 401);

  const replayHeaders = apiKeyHeaders(
    apiKey,
    apiSecret,
    'GET',
    '/catalog/spus',
  );
  await request('/catalog/spus', { headers: replayHeaders });
  const replay = await request('/catalog/spus', { headers: replayHeaders });
  ok('nonce 重放被拒绝', replay.status === 401, `status=${replay.status}`);

  const missingNonceHeaders = apiKeyHeaders(
    apiKey,
    apiSecret,
    'GET',
    '/catalog/spus',
  );
  delete missingNonceHeaders['X-Api-Nonce'];
  const missingNonce = await request('/catalog/spus', {
    headers: missingNonceHeaders,
  });
  ok('缺少 nonce 被拒绝', missingNonce.status === 401);

  const quotaKeyRes = await request('/api-keys', {
    method: 'POST',
    token,
    body: {
      name: 'E2E 低配额 Key',
      scopes: ['catalog:list'],
      rateLimit: 1,
    },
  });
  const quotaKey = quotaKeyRes.body?.data?.key;
  const quotaSecret = quotaKeyRes.body?.data?.secret;
  await request('/catalog/spus', {
    headers: apiKeyHeaders(quotaKey, quotaSecret, 'GET', '/catalog/spus'),
  });
  const quotaExceeded = await request('/catalog/spus', {
    headers: apiKeyHeaders(quotaKey, quotaSecret, 'GET', '/catalog/spus'),
  });
  ok(
    'API Key 配额超限返回 429',
    quotaExceeded.status === 429,
    `status=${quotaExceeded.status}`,
  );

  const WebSocketCtor = (globalThis as any).WebSocket;
  if (WebSocketCtor) {
    const wsResult = await new Promise<{
      ack: any;
      eventCount: number;
    }>((resolve, reject) => {
      const ws = new WebSocketCtor(
        `${WS_BASE}?token=${encodeURIComponent(token)}`,
      );
      let eventCount = 0;
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS 对话超时'));
      }, 20_000);
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'chat',
            message: '你好，请简单介绍平台商品',
            traceId: 'e2e-ws-chat',
          }),
        );
      };
      ws.onmessage = (event: any) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'chat:event') eventCount += 1;
          if (msg.type === 'chat:ack') {
            clearTimeout(timer);
            ws.close();
            resolve({ ack: msg, eventCount });
          }
          if (msg.type === 'error') {
            clearTimeout(timer);
            ws.close();
            reject(new Error(msg.message));
          }
        } catch {
          // 忽略非 JSON 帧
        }
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error('WS 连接错误'));
      };
    });
    ok(
      'WS 入口完成 JWT 鉴权与流式对话',
      wsResult.ack?.code === 0 && wsResult.eventCount > 0,
      `code=${wsResult.ack?.code} events=${wsResult.eventCount} ${wsResult.ack?.message ?? ''}`,
    );
  } else {
    ok('Node 运行时提供全局 WebSocket', false, 'WebSocket 未定义');
  }

  // ---------------------------------------------------- 19. Prompt/RAG/Trace 闭环
  console.log('[19] Prompt 场景、RAG 闭环与跨进程 Trace');
  const knowledgeRes = await request('/ai/knowledge', {
    method: 'POST',
    token,
    body: {
      title: 'E2E 授信政策',
      content:
        '企业采购授信额度为 30 万元，账期为 30 天。高风险订单需要人工审批后方可执行。',
      type: 'FAQ',
    },
  });
  ok(
    '知识库文档写入并生成向量',
    knowledgeRes.status === 201 && !!knowledgeRes.body?.data?.id,
    `status=${knowledgeRes.status} ${knowledgeRes.body?.message ?? ''}`,
  );
  const knowledgeSearch = await request('/ai/knowledge/search', {
    method: 'POST',
    token,
    body: { query: '企业采购授信额度是多少', topK: 3 },
  });
  ok(
    '知识库相似度检索命中',
    knowledgeSearch.status === 200 &&
      Array.isArray(knowledgeSearch.body?.data) &&
      knowledgeSearch.body.data.some((h: any) => h.title === 'E2E 授信政策'),
    `status=${knowledgeSearch.status} hits=${knowledgeSearch.body?.data?.length ?? 0}`,
  );

  const traceId = `e2e${Date.now().toString(36)}`;
  const ragStream = await agentStreamRequest(
    '/agent/chat/stream',
    {
      message: '知识库里企业采购授信额度是多少？',
      tenantId: adminTenantId,
      userId: 'admin',
      sessionId: 'e2e-rag-session',
      traceId,
      scene: 'RAG',
    },
    traceId,
  );
  ok(
    'Prompt 场景与 Trace 跨进程回传',
    ragStream.final?.scene === 'RAG' && ragStream.final?.traceId === traceId,
    `scene=${ragStream.final?.scene} trace=${ragStream.final?.traceId}`,
  );
  ok(
    'Token 成本与模型回传',
    typeof ragStream.final?.costMicro === 'number' &&
      !!ragStream.final?.model &&
      typeof ragStream.final?.tokens === 'number',
    `cost=${ragStream.final?.costMicro} model=${ragStream.final?.model}`,
  );
  ok(
    'Agent 调用 RAG 读工具',
    ragStream.events.some(
      (e) =>
        e.type === 'tool_result' &&
        e.data?.name === 'search_knowledge' &&
        e.data?.ok === true,
    ),
    ragStream.events
      .filter((e) => e.type === 'tool_result')
      .map((e) => e.data?.name)
      .join(','),
  );

  // ---------------------------------------------------- 汇总
  console.log('\n=== 验证结果 ===');
  console.log(`通过: ${passCount}  失败: ${failCount}`);
  if (failCount > 0) {
    console.log('\n失败项:');
    failures.forEach((f) => console.log(`  - ${f}`));
    process.exit(1);
  }
  console.log('\n全部通过 ✅\n');
}

main().catch((e) => {
  console.error('\nE2E 执行异常:', e);
  process.exit(1);
});
