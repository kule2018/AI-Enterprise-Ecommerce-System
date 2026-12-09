import { Injectable, OnModuleInit } from '@nestjs/common';
import { ToolRegistry } from './tool-registry';
import { GatewayClient } from './gateway-client.service';
import { AgentContext, ToolResult } from '../contracts/types';

/**
 * 电商工具集：读工具与写提案工具分别注册到不同分组。
 */
@Injectable()
export class EcommerceTools implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly gateway: GatewayClient,
  ) {}

  onModuleInit(): void {
    this.registerReadTools();
    this.registerWriteProposalTools();
  }

  // ------------------------------------------------------------ 读工具

  private registerReadTools(): void {
    this.registry.register({
      name: 'search_products',
      description: '按关键词搜索商品，支持类目、品牌、价格区间筛选，返回混合检索结果',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '搜索关键词' },
          categoryId: { type: 'string', description: '类目 id（可选）' },
          brandId: { type: 'string', description: '品牌 id（可选）' },
          minPrice: { type: 'number', description: '最低价（分，可选）' },
          maxPrice: { type: 'number', description: '最高价（分，可选）' },
          pageSize: { type: 'number', description: '返回数量，默认 10' },
        },
        required: ['keyword'],
      },
    });

    this.registry.register({
      name: 'get_product_detail',
      description: '查询商品详情，包含规格、参数、各 SKU 价格与库存',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {
          spuId: { type: 'string', description: '商品 SPU id' },
        },
        required: ['spuId'],
      },
    });

    this.registry.register({
      name: 'compare_price',
      description: '比价：对比同一商品下各 SKU 的价格差异',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {
          spuId: { type: 'string', description: '商品 SPU id' },
        },
        required: ['spuId'],
      },
    });

    this.registry.register({
      name: 'get_my_orders',
      description: '查询当前用户的订单列表',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            description:
              '订单状态：PENDING_PAYMENT/PAID/SHIPPED/COMPLETED/CANCELLED 等',
          },
          orderId: { type: 'string', description: '指定订单 id（可选）' },
        },
      },
    });

    this.registry.register({
      name: 'get_stock',
      description: '查询 SKU 在各仓库的可用库存',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {
          skuId: { type: 'string', description: 'SKU id' },
        },
        required: ['skuId'],
      },
    });

    this.registry.register({
      name: 'get_logistics',
      description: '查询订单的物流发货与轨迹信息',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {
          orderId: { type: 'string', description: '订单 id' },
        },
        required: ['orderId'],
      },
    });

    this.registry.register({
      name: 'get_cart',
      description: '查询当前用户购物车内容',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {},
      },
    });

    this.registry.register({
      name: 'get_my_coupons',
      description: '查询当前用户可用的优惠券',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {},
      },
    });

    this.registry.register({
      name: 'search_knowledge',
      description: '检索企业知识库/FAQ，返回相似度最高的片段与引用',
      kind: 'READ',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '检索问题或关键词' },
          topK: { type: 'number', description: '返回片段数，默认 5' },
        },
        required: ['query'],
      },
    });
  }

  // --------------------------------------------- 写工具（只生成提案）

  private registerWriteProposalTools(): void {
    this.registry.register({
      name: 'propose_add_to_cart',
      description: '将商品加入购物车。该操作不会直接执行，先生成提案待用户确认',
      kind: 'WRITE_PROPOSAL',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: '商品列表',
            items: {
              type: 'object',
              properties: {
                skuId: { type: 'string' },
                quantity: { type: 'number' },
              },
              required: ['skuId', 'quantity'],
            },
          },
        },
        required: ['items'],
      },
    });

    this.registry.register({
      name: 'propose_claim_coupon',
      description: '领取优惠券。该操作不会直接执行，先生成提案待用户确认',
      kind: 'WRITE_PROPOSAL',
      parameters: {
        type: 'object',
        properties: {
          couponId: { type: 'string', description: '优惠券 id' },
          name: { type: 'string', description: '优惠券名称（用于展示）' },
        },
        required: ['couponId'],
      },
    });

    this.registry.register({
      name: 'propose_submit_order',
      description: '提交订单。该操作不会直接执行，先生成提案待用户确认',
      kind: 'WRITE_PROPOSAL',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: '商品列表',
            items: {
              type: 'object',
              properties: {
                skuId: { type: 'string' },
                quantity: { type: 'number' },
              },
              required: ['skuId', 'quantity'],
            },
          },
          addressId: { type: 'string', description: '收货地址 id（可选）' },
          couponId: { type: 'string', description: '使用的优惠券 id（可选）' },
        },
        required: ['items'],
      },
    });

    this.registry.register({
      name: 'propose_apply_refund',
      description: '申请退款。该操作不会直接执行，先生成提案待用户确认',
      kind: 'WRITE_PROPOSAL',
      parameters: {
        type: 'object',
        properties: {
          orderId: { type: 'string', description: '订单 id' },
          amount: { type: 'number', description: '退款金额（分）' },
          reason: { type: 'string', description: '退款原因' },
        },
        required: ['orderId', 'amount'],
      },
    });

    this.registry.register({
      name: 'propose_cancel_order',
      description: '取消订单。该操作不会直接执行，先生成提案待用户确认',
      kind: 'WRITE_PROPOSAL',
      parameters: {
        type: 'object',
        properties: {
          orderId: { type: 'string', description: '订单 id' },
          reason: { type: 'string', description: '取消原因' },
        },
        required: ['orderId'],
      },
    });
  }

  /** 工具名 -> 网关路径映射 */
  private readonly pathMap: Record<string, string> = {
    search_products: '/ai/tools/search-products',
    get_product_detail: '/ai/tools/get-product',
    compare_price: '/ai/tools/compare-price',
    get_my_orders: '/ai/tools/get-order',
    get_stock: '/ai/tools/get-stock',
    get_logistics: '/ai/tools/get-logistics',
    get_cart: '/ai/tools/get-cart',
    get_my_coupons: '/ai/tools/get-coupons',
    search_knowledge: '/ai/tools/search-knowledge',
    propose_add_to_cart: '/ai/tools/proposals/add-to-cart',
    propose_claim_coupon: '/ai/tools/proposals/claim-coupon',
    propose_submit_order: '/ai/tools/proposals/submit-order',
    propose_apply_refund: '/ai/tools/proposals/apply-refund',
    propose_cancel_order: '/ai/tools/proposals/cancel-order',
  };

  /** 执行工具调用 */
  async invoke(
    name: string,
    args: Record<string, any>,
    ctx: AgentContext,
  ): Promise<ToolResult> {
    const tool = this.registry.get(name);
    if (!tool) {
      return { ok: false, error: `未知工具: ${name}` };
    }

    const check = this.registry.validate(name, args);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    const path = this.pathMap[name];
    if (!path) {
      return { ok: false, error: `工具未接入网关: ${name}` };
    }

    const body = {
      ...args,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      sessionId: ctx.sessionId,
      traceId: ctx.traceId,
    };

    return this.gateway.callTool(path, body, ctx.traceId);
  }
}
