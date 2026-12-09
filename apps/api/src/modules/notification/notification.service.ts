import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification } from '../../database/entities/notify.notification.entity';
import { Ticket } from '../../database/entities/notify.ticket.entity';
import { NotificationPreference } from '../../database/entities/notify.notification-preference.entity';
import { generateBizNo } from '../../common/utils/id';

/** 通知模板（文档 22.1）：模板编码 + 参数化渲染 */
export interface NotificationTemplate {
  code: string;
  title: string;
  content: string;
  /** 是否交易类通知（不可退订） */
  transactional: boolean;
}

/**
 * 通知模板库。
 * 业务侧只传参数不传文案，模板变更走版本化管理。
 */
export const NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  {
    code: 'ORDER_CREATED',
    title: '订单提交成功',
    content: '您的订单 {orderNo} 已提交成功，实付 ¥{payAmount}，请尽快完成支付。',
    transactional: true,
  },
  {
    code: 'PAYMENT_SUCCESS',
    title: '支付成功',
    content: '订单 {orderNo} 支付成功，实付 ¥{payAmount}。',
    transactional: true,
  },
  {
    code: 'ORDER_CLOSED',
    title: '订单已关闭',
    content: '订单 {orderNo} 因超时未支付已关闭，库存与优惠券已释放。',
    transactional: true,
  },
  {
    code: 'ORDER_SHIPPED',
    title: '商品已发货',
    content: '订单 {orderNo} 已发货，物流公司 {logisticsName}，运单号 {trackingNo}。',
    transactional: true,
  },
  {
    code: 'ORDER_RECEIVED',
    title: '交易完成',
    content: '订单 {orderNo} 已确认收货，欢迎对商品发表评价。',
    transactional: true,
  },
  {
    code: 'AFTERSALE_AUDITED',
    title: '售后审核结果',
    content: '售后单 {afterSaleNo} 审核{auditResult}，{auditRemark}',
    transactional: true,
  },
  {
    code: 'AFTERSALE_REFUNDED',
    title: '退款到账',
    content: '售后单 {afterSaleNo} 退款 ¥{refundAmount} 已发起，请留意到账。',
    transactional: true,
  },
  {
    code: 'RETURN_RECEIVED',
    title: '退货已签收',
    content: '售后单 {afterSaleNo} 的退货已签收，等待质检结果。',
    transactional: true,
  },
  {
    code: 'INQUIRY_QUOTED',
    title: '收到新的报价',
    content: '您的询价单 {inquiryNo} 收到供应商报价，请及时查看。',
    transactional: true,
  },
  {
    code: 'SETTLEMENT_CREATED',
    title: '结算单已生成',
    content: '账期 {periodStart} ~ {periodEnd} 的结算单 {settlementNo} 已生成，应结 ¥{settleAmount}。',
    transactional: true,
  },
  {
    code: 'RISK_BLOCKED',
    title: '交易被风控拦截',
    content: '本次操作被风控拦截：{hitRules}。如有疑问请联系客服。',
    transactional: true,
  },
  {
    code: 'PROMOTION_ACTIVITY',
    title: '你关注的活动开始了',
    content: '{activityName} 已开始，{activityDescription}',
    transactional: false,
  },
];

export interface SendNotificationDto {
  tenantId: string;
  recipientId: string;
  recipientType?: 'USER' | 'MERCHANT' | 'OPERATOR';
  templateCode: string;
  params?: Record<string, any>;
  channel?: 'INAPP' | 'SMS' | 'EMAIL' | 'PUSH' | 'WEBHOOK';
  bizType?: string;
  bizId?: string;
}

export interface CreateTicketDto {
  tenantId: string;
  title: string;
  content?: string;
  type?: string;
  priority?: string;
  source?: string;
  submitterId?: string;
  bizType?: string;
  bizId?: string;
}

/**
 * 通知与工单服务（文档 22 章）。
 *
 * 通知：模板化渲染 + 状态流转 + 重试计数，走异步投递不阻塞主链路。
 * 工单：状态机驱动，处理记录留痕，SLA 设定响应时限。
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    @InjectRepository(Ticket) private readonly ticketRepo: Repository<Ticket>,
    @InjectRepository(NotificationPreference)
    private readonly preferenceRepo: Repository<NotificationPreference>,
  ) {}

  // ------------------------------------------------------------ 通知

  /**
   * 发送通知：渲染模板并落库，状态置为已发送。
   * 幂等：同租户 + 接收人 + 模板 + 业务单据在时间窗内去重。
   */
  async send(dto: SendNotificationDto): Promise<Notification> {
    const template = NOTIFICATION_TEMPLATES.find(
      (t) => t.code === dto.templateCode,
    );
    if (!template) {
      throw new NotFoundException(
        `通知模板不存在: ${dto.templateCode}`,
      );
    }

    // 订阅检查（文档 22.5）：营销类可退订，交易类不受影响
    const channel = dto.channel ?? 'INAPP';
    if (!(await this.isSubscribed(dto.tenantId, dto.recipientId, dto.templateCode, channel))) {
      this.logger.log(`通知被用户退订，跳过: ${dto.templateCode} -> ${dto.recipientId}`);
      return null as any;
    }

    // 去重：5 分钟内同接收人同模板同业务单据只发一条
    const duplicate = await this.notificationRepo.findOne({
      where: {
        tenantId: dto.tenantId,
        recipientId: dto.recipientId,
        templateCode: dto.templateCode,
        bizId: dto.bizId ?? null,
        status: 'SENT',
      },
      order: { createdAt: 'DESC' },
    });
    if (
      duplicate &&
      Date.now() - duplicate.createdAt.getTime() < 5 * 60 * 1000
    ) {
      return duplicate;
    }

    const notification = await this.notificationRepo.save(
      this.notificationRepo.create({
        tenantId: dto.tenantId,
        recipientId: dto.recipientId,
        recipientType: dto.recipientType ?? 'USER',
        channel: dto.channel ?? 'INAPP',
        templateCode: dto.templateCode,
        params: dto.params ? JSON.stringify(dto.params) : null,
        title: this.render(template.title, dto.params),
        content: this.render(template.content, dto.params),
        bizType: dto.bizType ?? null,
        bizId: dto.bizId ?? null,
        status: 'SENT',
        sentAt: new Date(),
        transactional: template.transactional,
        retryCount: 0,
      }),
    );

    this.logger.log(
      `通知已发送: ${dto.templateCode} -> ${dto.recipientId}`,
    );
    return notification;
  }

  /**
   * 渲染模板：{key} 占位符替换，缺失参数保留原样便于排查。
   */
  private render(
    template: string,
    params?: Record<string, any>,
  ): string {
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, key) => {
      const value = params[key];
      return value === undefined || value === null ? match : String(value);
    });
  }

  /**
   * 通知列表（收件箱）。
   */
  async listNotifications(params: {
    tenantId: string;
    recipientId: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.tenantId = :tenantId', { tenantId: params.tenantId })
      .andWhere('n.recipientId = :recipientId', {
        recipientId: params.recipientId,
      });
    if (params.status) {
      qb.andWhere('n.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('n.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((n) => ({
        id: n.id,
        templateCode: n.templateCode,
        channel: n.channel,
        title: n.title,
        content: n.content,
        bizType: n.bizType,
        bizId: n.bizId,
        status: n.status,
        sentAt: n.sentAt,
        readAt: n.readAt,
        createdAt: n.createdAt,
      })),
      total,
    };
  }

  /**
   * 标记已读。
   */
  async markRead(id: string, recipientId: string): Promise<Notification> {
    const notification = await this.notificationRepo.findOne({ where: { id } });
    if (!notification) throw new NotFoundException('通知不存在');
    if (notification.recipientId !== recipientId) {
      throw new NotFoundException('通知不存在');
    }
    notification.status = 'READ';
    notification.readAt = new Date();
    return this.notificationRepo.save(notification);
  }

  /**
   * 未读数量。
   */
  async countUnread(
    tenantId: string,
    recipientId: string,
  ): Promise<number> {
    return this.notificationRepo.count({
      where: { tenantId, recipientId, status: 'SENT' },
    });
  }

  // ------------------------------------------------------------ 订阅偏好

  /** 取通知模板列表（供偏好页展示） */
  listTemplates(): NotificationTemplate[] {
    return NOTIFICATION_TEMPLATES;
  }

  /** 取用户全部偏好；未设置的模板默认订阅 */
  async getPreferences(tenantId: string, userId: string): Promise<any[]> {
    const saved = await this.preferenceRepo.find({ where: { tenantId, userId } });
    const map = new Map(saved.map((p) => [`${p.templateCode}:${p.channel}`, p]));
    return NOTIFICATION_TEMPLATES.map((t) => {
      const item = map.get(`${t.code}:INAPP`);
      return {
        templateCode: t.code,
        title: t.title,
        transactional: t.transactional,
        channel: 'INAPP',
        subscribed: t.transactional ? true : item?.subscribed ?? true,
      };
    });
  }

  /**
   * 更新订阅偏好。交易类通知不可退订（文档 22.5）。
   */
  async updatePreference(dto: {
    tenantId: string;
    userId: string;
    templateCode: string;
    channel: string;
    subscribed: boolean;
  }): Promise<NotificationPreference> {
    const template = NOTIFICATION_TEMPLATES.find((t) => t.code === dto.templateCode);
    if (!template) throw new NotFoundException(`通知模板不存在: ${dto.templateCode}`);
    if (template.transactional && !dto.subscribed) {
      throw new Error('交易类通知不可退订');
    }

    const existing = await this.preferenceRepo.findOne({
      where: {
        tenantId: dto.tenantId,
        userId: dto.userId,
        templateCode: dto.templateCode,
        channel: dto.channel,
      },
    });
    if (existing) {
      existing.subscribed = dto.subscribed;
      existing.transactional = template.transactional;
      return this.preferenceRepo.save(existing);
    }
    return this.preferenceRepo.save(
      this.preferenceRepo.create({
        tenantId: dto.tenantId,
        userId: dto.userId,
        templateCode: dto.templateCode,
        channel: dto.channel,
        subscribed: dto.subscribed,
        transactional: template.transactional,
      }),
    );
  }

  /** 是否已订阅；未设置视为订阅；交易类始终为 true */
  async isSubscribed(
    tenantId: string,
    userId: string,
    templateCode: string,
    channel: string,
  ): Promise<boolean> {
    const template = NOTIFICATION_TEMPLATES.find((t) => t.code === templateCode);
    if (template?.transactional) return true;
    const pref = await this.preferenceRepo.findOne({
      where: { tenantId, userId, templateCode, channel },
    });
    return pref?.subscribed ?? true;
  }

  /**
   * 租户级通知记录（运营监控）：按模板 / 状态检索，不受接收人限制。
   */
  async listTenantNotifications(params: {
    tenantId: string;
    status?: string;
    templateCode?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.status) {
      qb.andWhere('n.status = :status', { status: params.status });
    }
    if (params.templateCode) {
      qb.andWhere('n.templateCode = :templateCode', {
        templateCode: params.templateCode,
      });
    }
    const [list, total] = await qb
      .orderBy('n.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((n) => ({
        id: n.id,
        recipientId: n.recipientId,
        recipientType: n.recipientType,
        templateCode: n.templateCode,
        channel: n.channel,
        title: n.title,
        content: n.content,
        bizType: n.bizType,
        bizId: n.bizId,
        status: n.status,
        transactional: n.transactional,
        retryCount: n.retryCount,
        sentAt: n.sentAt,
        readAt: n.readAt,
        createdAt: n.createdAt,
      })),
      total,
    };
  }

  // ------------------------------------------------------------ 客服工单

  /**
   * 创建工单。系统触发工单自动计算 SLA 时限。
   */
  async createTicket(dto: CreateTicketDto): Promise<Ticket> {
    const priority = dto.priority ?? 'NORMAL';
    // SLA：优先级越高响应时限越短
    const slaHours =
      priority === 'URGENT'
        ? 2
        : priority === 'HIGH'
          ? 8
          : priority === 'NORMAL'
            ? 24
            : 48;

    return this.ticketRepo.save(
      this.ticketRepo.create({
        ticketNo: generateBizNo('TKT'),
        tenantId: dto.tenantId,
        source: dto.source ?? 'USER',
        type: dto.type ?? 'OTHER',
        priority,
        title: dto.title,
        content: dto.content ?? null,
        bizType: dto.bizType ?? null,
        bizId: dto.bizId ?? null,
        submitterId: dto.submitterId ?? null,
        status: 'OPEN',
        dueAt: new Date(Date.now() + slaHours * 60 * 60 * 1000),
        records: JSON.stringify([
          {
            action: 'CREATE',
            operatorId: dto.submitterId ?? null,
            operatorType: dto.source ?? 'USER',
            content: dto.content ?? dto.title,
            createdAt: Date.now(),
          },
        ]),
      }),
    );
  }

  /**
   * 处理工单：流转状态并记录处理过程。
   */
  async handleTicket(
    ticketId: string,
    dto: {
      status?: string;
      content?: string;
      operatorId: string;
      operatorType?: string;
      resolution?: string;
    },
  ): Promise<Ticket> {
    const ticket = await this.ticketRepo.findOne({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('工单不存在');

    const allowed: Record<string, string[]> = {
      OPEN: ['PROCESSING', 'RESOLVED', 'CLOSED'],
      PROCESSING: ['PENDING_USER', 'RESOLVED', 'CLOSED'],
      PENDING_USER: ['PROCESSING', 'RESOLVED', 'CLOSED'],
      RESOLVED: ['CLOSED', 'PROCESSING'],
      CLOSED: [],
    };
    const next = dto.status ?? 'PROCESSING';
    if (!allowed[ticket.status]?.includes(next)) {
      throw new Error(
        `工单状态不允许流转: ${ticket.status} -> ${next}`,
      );
    }

    ticket.status = next;
    if (dto.operatorId) ticket.assigneeId = dto.operatorId;
    if (!ticket.firstResponseAt) ticket.firstResponseAt = new Date();
    if (next === 'RESOLVED') {
      ticket.resolvedAt = new Date();
      ticket.resolution = dto.resolution ?? dto.content ?? null;
    }
    if (next === 'CLOSED') ticket.closedAt = new Date();

    const records = ticket.records ? JSON.parse(ticket.records) : [];
    records.push({
      action: next,
      operatorId: dto.operatorId,
      operatorType: dto.operatorType ?? 'OPERATOR',
      content: dto.content ?? null,
      createdAt: Date.now(),
    });
    ticket.records = JSON.stringify(records);

    return this.ticketRepo.save(ticket);
  }

  /**
   * 工单列表。
   */
  async listTickets(params: {
    tenantId: string;
    status?: string;
    type?: string;
    submitterId?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.ticketRepo
      .createQueryBuilder('t')
      .where('t.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.status) qb.andWhere('t.status = :status', { status: params.status });
    if (params.type) qb.andWhere('t.type = :type', { type: params.type });
    if (params.submitterId) {
      qb.andWhere('t.submitterId = :submitterId', {
        submitterId: params.submitterId,
      });
    }
    const [list, total] = await qb
      .orderBy('t.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((t) => ({
        id: t.id,
        ticketNo: t.ticketNo,
        source: t.source,
        type: t.type,
        priority: t.priority,
        title: t.title,
        content: t.content,
        bizType: t.bizType,
        bizId: t.bizId,
        submitterId: t.submitterId,
        assigneeId: t.assigneeId,
        status: t.status,
        dueAt: t.dueAt,
        firstResponseAt: t.firstResponseAt,
        resolvedAt: t.resolvedAt,
        closedAt: t.closedAt,
        records: t.records ? JSON.parse(t.records) : [],
        resolution: t.resolution,
        createdAt: t.createdAt,
      })),
      total,
    };
  }

  /**
   * 超时未响应工单（运营监控）。
   */
  async listOverdueTickets(tenantId: string): Promise<any[]> {
    const tickets = await this.ticketRepo.find({
      where: { tenantId, status: 'OPEN' },
    });
    const now = Date.now();
    return tickets
      .filter((t) => t.dueAt && t.dueAt.getTime() < now)
      .map((t) => ({
        id: t.id,
        ticketNo: t.ticketNo,
        title: t.title,
        priority: t.priority,
        dueAt: t.dueAt,
        overdueHours: Math.floor((now - t.dueAt!.getTime()) / 3600_000),
      }))
      .sort((a, b) => b.overdueHours - a.overdueHours);
  }
}
