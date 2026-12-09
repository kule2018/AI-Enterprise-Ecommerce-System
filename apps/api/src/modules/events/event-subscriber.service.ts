import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EventBus, DomainEvent } from '../../common/modules/mq/event-bus';
import { AuditService } from '../audit/audit.service';
import { SearchService } from '../search/search.service';
import { CatalogService } from '../catalog/catalog.service';

/**
 * 事件订阅者（文档 2.5 调用关系 / 9.3 最终一致性）。
 *
 * 商品域通过 MQ 事件驱动搜索索引同步；支付、库存、权限变更通过事件写审计日志。
 * 消费失败由 EventBus 统一重试（指数退避），超限进入死信队列。
 */
@Injectable()
export class EventSubscriberService implements OnModuleInit {
  private readonly logger = new Logger(EventSubscriberService.name);

  constructor(
    private readonly eventBus: EventBus,
    private readonly auditService: AuditService,
    private readonly searchService: SearchService,
    private readonly catalogService: CatalogService,
  ) {}

  onModuleInit(): void {
    this.eventBus.subscribe('catalog.spu.created', (e) =>
      this.handleSpuChanged(e, 'created'),
    );
    this.eventBus.subscribe('catalog.spu.status.changed', (e) =>
      this.handleSpuChanged(e, 'status'),
    );
    this.eventBus.subscribe('payment.succeeded', (e) =>
      this.handlePaymentSucceeded(e),
    );
    this.eventBus.subscribe('inventory.reserved', (e) =>
      this.handleInventoryReserved(e),
    );
    this.eventBus.subscribe('user.role_permissions.changed', (e) =>
      this.handlePermissionChanged(e),
    );
    this.eventBus.subscribe('user.created', (e) => this.handleUserChanged(e));
    this.eventBus.subscribe('user.updated', (e) => this.handleUserChanged(e));
    this.logger.log('事件订阅者已注册');
  }

  /** 商品变更 -> 搜索索引同步 */
  private async handleSpuChanged(
    event: DomainEvent,
    reason: 'created' | 'status',
  ): Promise<void> {
    const payload = event.payload ?? {};
    const spuId = payload.spuId ?? event.aggregateId;
    if (!spuId) return;
    await this.searchService.indexSpu(payload.tenantId, spuId);
    this.logger.debug(
      `搜索索引已同步：spu=${spuId}（${reason}）`,
    );
  }

  /** 支付成功 -> 审计 */
  private async handlePaymentSucceeded(event: DomainEvent): Promise<void> {
    const p = event.payload ?? {};
    await this.auditService.record({
      tenantId: p.tenantId,
      userId: p.userId,
      operatorType: 'SYSTEM',
      module: 'payment',
      action: 'payment.success',
      targetType: 'Payment',
      targetId: p.paymentId ?? event.aggregateId,
      message: `支付成功 ${p.paymentNo ?? ''}`,
      detail: { orderId: p.orderId, amount: p.amount },
    });
  }

  /** 库存预占 -> 审计 */
  private async handleInventoryReserved(event: DomainEvent): Promise<void> {
    const p = event.payload ?? {};
    await this.auditService.record({
      tenantId: p.tenantId,
      operatorType: 'SYSTEM',
      module: 'inventory',
      action: 'inventory.reserve',
      targetType: 'Order',
      targetId: p.orderId ?? event.aggregateId,
      message: `库存预占 ${p.orderId ?? ''}`,
      detail: { items: p.items ?? [] },
    });
  }

  /** 权限变更 -> 审计（落地约束 #8） */
  private async handlePermissionChanged(event: DomainEvent): Promise<void> {
    const p = event.payload ?? {};
    await this.auditService.record({
      tenantId: p.tenantId,
      userId: p.operatorId,
      operatorType: 'ADMIN',
      module: 'rbac',
      action: 'role.permissions.changed',
      targetType: 'Role',
      targetId: p.roleId,
      message: `角色权限变更 ${p.roleName ?? p.roleId ?? ''}`,
      detail: {
        roleId: p.roleId,
        permissionCodes: p.permissionCodes ?? [],
      },
    });
  }

  /** 用户变更 -> 审计 */
  private async handleUserChanged(event: DomainEvent): Promise<void> {
    const p = event.payload ?? {};
    await this.auditService.record({
      tenantId: p.tenantId,
      userId: p.operatorId ?? p.userId,
      operatorType: 'ADMIN',
      module: 'user',
      action: event.type,
      targetType: 'User',
      targetId: p.userId,
      message: `${event.type === 'user.created' ? '创建' : '更新'}用户 ${p.username ?? p.userId ?? ''}`,
      detail: p.detail ?? {},
    });
  }
}
