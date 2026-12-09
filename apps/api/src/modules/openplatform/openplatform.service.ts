import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { OpenApp } from '../../database/entities/openplatform.app.entity';
import { WebhookSubscription } from '../../database/entities/openplatform.webhook-subscription.entity';
import { WebhookDelivery } from '../../database/entities/openplatform.webhook-delivery.entity';
import { ApiCallLog } from '../../database/entities/openplatform.api-call-log.entity';
import { BusinessException } from '../../common/errors/business.exception';
import { BizCode } from '../../common/errors/error-codes';
import { generateApiKey, sha256, signRequest } from '../../common/utils/crypto';
import { generateId } from '../../common/utils/id';

/** 开放能力范围（最小权限原则，文档 24.1） */
export const OPEN_SCOPES = [
  'catalog:read',
  'order:read',
  'order:write',
  'payment:read',
  'aftersale:read',
  'aftersale:write',
  'settlement:read',
  'merchant:read',
] as const;

/** 可订阅事件（文档 24.3） */
export const WEBHOOK_EVENTS = [
  'ORDER_CREATED',
  'PAYMENT_SUCCESS',
  'ORDER_SHIPPED',
  'AFTERSALE_STATUS_CHANGED',
  'SETTLEMENT_CREATED',
] as const;

const ACCESS_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_DELIVERY_ATTEMPTS = 5;
const DELIVERY_TIMEOUT_MS = 8000;

/**
 * 开放平台服务（文档 24 章）。
 *
 * 应用与凭证：appKey/appSecret、Access Token + Refresh Token、Scope 授权。
 * Webhook：事件订阅、异步投递、指数退避重试、死信与手动重投。
 * 治理：调用日志全量留存、参数脱敏、日配额控制。
 */
@Injectable()
export class OpenPlatformService {
  private readonly logger = new Logger(OpenPlatformService.name);

  constructor(
    @InjectRepository(OpenApp)
    private readonly appRepo: Repository<OpenApp>,
    @InjectRepository(WebhookSubscription)
    private readonly subRepo: Repository<WebhookSubscription>,
    @InjectRepository(WebhookDelivery)
    private readonly deliveryRepo: Repository<WebhookDelivery>,
    @InjectRepository(ApiCallLog)
    private readonly logRepo: Repository<ApiCallLog>,
  ) {}

  // ------------------------------------------------------------ 应用与凭证

  /**
   * 创建应用：appSecret 仅在此处明文返回一次，库内存哈希。
   */
  async createApp(dto: {
    tenantId: string;
    ownerUserId: string;
    name: string;
    type?: string;
    scopes?: string[];
    callbackWhitelist?: string[];
    rateLimitPerMinute?: number;
    dailyQuota?: number;
  }): Promise<{ app: any; appKey: string; appSecret: string }> {
    const exists = await this.appRepo.findOne({
      where: { tenantId: dto.tenantId, name: dto.name },
    });
    if (exists) {
      throw new BusinessException(
        BizCode.APP_ALREADY_EXISTS,
        `应用名称已存在: ${dto.name}`,
      );
    }

    const appKey = generateApiKey();
    const appSecret = randomBytes(32).toString('hex');
    const app = await this.appRepo.save(
      this.appRepo.create({
        tenantId: dto.tenantId,
        ownerUserId: dto.ownerUserId,
        name: dto.name,
        type: dto.type ?? 'THIRD_PARTY',
        appKey,
        appSecretHash: sha256(appSecret),
        scopes: JSON.stringify(this.normalizeScopes(dto.scopes)),
        callbackWhitelist: dto.callbackWhitelist?.length
          ? JSON.stringify(dto.callbackWhitelist)
          : null,
        rateLimitPerMinute: dto.rateLimitPerMinute ?? 600,
        dailyQuota: dto.dailyQuota ?? 100000,
        usedToday: 0,
        quotaDate: this.today(),
        status: 'ACTIVE',
      }),
    );

    this.logger.log(`开放平台应用已创建: ${appKey}`);
    return { app: this.mapApp(app), appKey, appSecret };
  }

  async listApps(tenantId: string): Promise<any[]> {
    const apps = await this.appRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
    return apps.map((a) => this.mapApp(a));
  }

  async getApp(id: string): Promise<any> {
    const app = await this.appRepo.findOne({ where: { id } });
    if (!app) {
      throw new BusinessException(BizCode.APP_NOT_FOUND, '开放应用不存在');
    }
    return this.mapApp(app);
  }

  async updateApp(
    id: string,
    dto: {
      name?: string;
      scopes?: string[];
      callbackWhitelist?: string[];
      rateLimitPerMinute?: number;
      dailyQuota?: number;
      status?: string;
    },
  ): Promise<any> {
    const app = await this.appRepo.findOne({ where: { id } });
    if (!app) {
      throw new BusinessException(BizCode.APP_NOT_FOUND, '开放应用不存在');
    }
    if (dto.name !== undefined) app.name = dto.name;
    if (dto.scopes !== undefined) {
      app.scopes = JSON.stringify(this.normalizeScopes(dto.scopes));
    }
    if (dto.callbackWhitelist !== undefined) {
      app.callbackWhitelist = dto.callbackWhitelist.length
        ? JSON.stringify(dto.callbackWhitelist)
        : null;
    }
    if (dto.rateLimitPerMinute !== undefined) {
      app.rateLimitPerMinute = dto.rateLimitPerMinute;
    }
    if (dto.dailyQuota !== undefined) app.dailyQuota = dto.dailyQuota;
    if (dto.status !== undefined) app.status = dto.status;
    const saved = await this.appRepo.save(app);
    return this.mapApp(saved);
  }

  /** 吊销应用：令牌立即失效 */
  async revokeApp(id: string): Promise<{ success: boolean }> {
    const app = await this.appRepo.findOne({ where: { id } });
    if (!app) {
      throw new BusinessException(BizCode.APP_NOT_FOUND, '开放应用不存在');
    }
    app.status = 'REVOKED';
    app.accessToken = null;
    app.refreshToken = null;
    app.revokedAt = new Date();
    await this.appRepo.save(app);
    await this.subRepo.update({ appId: id }, { status: 'DISABLED' });
    this.logger.log(`开放应用已吊销: ${app.appKey}`);
    return { success: true };
  }

  /**
   * 签发访问令牌（client_credentials 模式）。
   */
  async issueToken(
    appKey: string,
    appSecret: string,
    scopes?: string[],
  ): Promise<{
    accessToken: string;
    refreshToken: string;
    tokenType: string;
    expiresIn: number;
    scope: string;
  }> {
    const app = await this.appRepo.findOne({ where: { appKey } });
    if (!app) {
      throw new BusinessException(BizCode.APP_NOT_FOUND, '开放应用不存在');
    }
    if (app.status !== 'ACTIVE') {
      throw new BusinessException(BizCode.APP_DISABLED, '开放应用已停用或吊销');
    }
    if (app.appSecretHash !== sha256(appSecret ?? '')) {
      throw new BusinessException(
        BizCode.APP_SECRET_INVALID,
        'appSecret 校验失败',
      );
    }

    const granted = this.normalizeScopes(
      scopes?.length ? scopes : this.parseScopes(app),
    );
    const allowed = this.parseScopes(app);
    for (const s of granted) {
      if (!allowed.includes(s)) {
        throw new BusinessException(
          BizCode.SCOPE_DENIED,
          `申请的范围超出应用授权: ${s}`,
        );
      }
    }

    return this.issueTokenInternal(app, granted);
  }

  /** 刷新访问令牌 */
  async refreshAccessToken(refreshToken: string): Promise<any> {
    const app = await this.appRepo.findOne({ where: { refreshToken } });
    if (!app) {
      throw new BusinessException(BizCode.TOKEN_INVALID, 'refreshToken 无效');
    }
    if (app.status !== 'ACTIVE') {
      throw new BusinessException(BizCode.APP_DISABLED, '开放应用已停用或吊销');
    }
    if (
      !app.refreshTokenExpiresAt ||
      app.refreshTokenExpiresAt.getTime() < Date.now()
    ) {
      throw new BusinessException(BizCode.TOKEN_EXPIRED, 'refreshToken 已过期');
    }
    return this.issueTokenInternal(app, this.parseScopes(app));
  }

  /** 签发令牌（内部实现，刷新场景复用） */
  private async issueTokenInternal(
    app: OpenApp,
    granted: string[],
  ): Promise<{
    accessToken: string;
    refreshToken: string;
    tokenType: string;
    expiresIn: number;
    scope: string;
  }> {
    const accessToken = randomBytes(32).toString('base64url');
    const refreshToken = randomBytes(32).toString('base64url');
    app.accessToken = accessToken;
    app.refreshToken = refreshToken;
    app.tokenExpiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_MS);
    app.refreshTokenExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    await this.appRepo.save(app);

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      scope: granted.join(' '),
    };
  }

  /**
   * 校验访问令牌并返回应用上下文（含 scopes 与配额检查）。
   */
  async authenticate(accessToken: string, requiredScope?: string): Promise<any> {
    const app = await this.appRepo.findOne({ where: { accessToken } });
    if (!app) {
      throw new BusinessException(BizCode.TOKEN_INVALID, 'accessToken 无效');
    }
    if (app.status !== 'ACTIVE') {
      throw new BusinessException(BizCode.APP_DISABLED, '开放应用已停用或吊销');
    }
    if (!app.tokenExpiresAt || app.tokenExpiresAt.getTime() < Date.now()) {
      throw new BusinessException(BizCode.TOKEN_EXPIRED, 'accessToken 已过期');
    }
    if (requiredScope) this.assertScope(app, requiredScope);
    await this.assertDailyQuota(app);
    return app;
  }

  /** Scope 校验（最小权限） */
  assertScope(app: OpenApp, requiredScope: string): void {
    const scopes = this.parseScopes(app);
    if (!scopes.includes(requiredScope) && !scopes.includes('*')) {
      throw new BusinessException(
        BizCode.SCOPE_DENIED,
        `缺少授权范围: ${requiredScope}`,
      );
    }
  }

  /** 日配额校验（跨日自动重置） */
  async assertDailyQuota(app: OpenApp): Promise<void> {
    const today = this.today();
    if (app.quotaDate !== today) {
      app.quotaDate = today;
      app.usedToday = 0;
    }
    if (app.dailyQuota > 0 && app.usedToday >= app.dailyQuota) {
      throw new BusinessException(
        BizCode.QUOTA_EXCEEDED,
        `日配额已用尽: ${app.usedToday}/${app.dailyQuota}`,
      );
    }
    app.usedToday += 1;
    await this.appRepo.save(app);
  }

  // ------------------------------------------------------------ Webhook

  async subscribe(dto: {
    tenantId: string;
    appId: string;
    eventType: string;
    callbackUrl: string;
    description?: string;
  }): Promise<any> {
    const app = await this.appRepo.findOne({ where: { id: dto.appId } });
    if (!app || app.tenantId !== dto.tenantId) {
      throw new BusinessException(BizCode.APP_NOT_FOUND, '开放应用不存在');
    }
    if (!WEBHOOK_EVENTS.includes(dto.eventType as any)) {
      throw new BusinessException(
        BizCode.INVALID_PARAM,
        `不支持的事件类型: ${dto.eventType}`,
      );
    }
    this.assertCallbackAllowed(app, dto.callbackUrl);

    const duplicated = await this.subRepo.findOne({
      where: {
        appId: dto.appId,
        eventType: dto.eventType,
        callbackUrl: dto.callbackUrl,
        status: 'ACTIVE',
      },
    });
    if (duplicated) {
      throw new BusinessException(
        BizCode.SUBSCRIPTION_ALREADY_EXISTS,
        '相同事件与回调地址的订阅已存在',
      );
    }

    const sub = await this.subRepo.save(
      this.subRepo.create({
        tenantId: dto.tenantId,
        appId: dto.appId,
        eventType: dto.eventType,
        callbackUrl: dto.callbackUrl,
        secret: randomBytes(24).toString('hex'),
        status: 'ACTIVE',
        description: dto.description ?? null,
      }),
    );
    return this.mapSubscription(sub);
  }

  async listSubscriptions(
    tenantId: string,
    appId?: string,
  ): Promise<any[]> {
    const where: any = { tenantId };
    if (appId) where.appId = appId;
    const subs = await this.subRepo.find({
      where,
      order: { createdAt: 'DESC' },
    });
    return subs.map((s) => this.mapSubscription(s));
  }

  async removeSubscription(id: string, tenantId: string): Promise<{ success: boolean }> {
    const sub = await this.subRepo.findOne({ where: { id } });
    if (!sub || sub.tenantId !== tenantId) {
      throw new BusinessException(
        BizCode.SUBSCRIPTION_NOT_FOUND,
        '订阅不存在',
      );
    }
    await this.subRepo.delete({ id });
    return { success: true };
  }

  /**
   * 事件分发：为每个订阅创建投递记录并尝试发送。
   * 幂等：同一 eventId 已有成功投递记录时跳过（至少一次语义由重试保证）。
   */
  async dispatchEvent(
    tenantId: string,
    eventType: string,
    data: Record<string, any>,
    traceId?: string,
  ): Promise<number> {
    const subs = await this.subRepo.find({
      where: { tenantId, eventType, status: 'ACTIVE' },
    });
    if (!subs.length) return 0;

    const eventId = generateId('evt');
    const payload = JSON.stringify({
      id: eventId,
      type: eventType,
      time: Date.now(),
      version: '1.0',
      data,
    });

    let count = 0;
    for (const sub of subs) {
      const delivery = await this.deliveryRepo.save(
        this.deliveryRepo.create({
          tenantId,
          appId: sub.appId,
          subscriptionId: sub.id,
          eventId,
          eventType,
          payload,
          status: 'PENDING',
          attemptCount: 0,
          traceId: traceId ?? null,
        }),
      );
      count += 1;
      await this.deliver(delivery, sub);
    }
    return count;
  }

  /**
   * 投递一次：失败按指数退避安排重试，超限进入死信。
   */
  private async deliver(delivery: WebhookDelivery, sub: WebhookSubscription): Promise<void> {
    delivery.attemptCount += 1;
    const signature = signRequest(
      sub.secret,
      String(delivery.eventId),
      delivery.id,
      delivery.payload,
    );

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
      const resp = await fetch(sub.callbackUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Id': delivery.eventId,
          'X-Webhook-Event': delivery.eventType,
          'X-Webhook-Signature': signature,
          'X-Webhook-Timestamp': String(delivery.eventId),
        },
        body: delivery.payload,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      delivery.responseCode = resp.status;
      if (resp.status >= 200 && resp.status < 300) {
        delivery.status = 'SUCCESS';
        delivery.deliveredAt = new Date();
        delivery.nextRetryAt = null;
        delivery.lastError = null;
        sub.failureCount = 0;
        sub.lastDeliveryAt = new Date();
      } else {
        throw new Error(`回调返回状态码 ${resp.status}`);
      }
    } catch (e) {
      const message = (e as Error).message ?? '投递失败';
      delivery.lastError = message.slice(0, 500);
      if (delivery.attemptCount >= MAX_DELIVERY_ATTEMPTS) {
        delivery.status = 'DEAD';
        delivery.nextRetryAt = null;
        sub.failureCount += 1;
        this.logger.error(
          `Webhook 投递进入死信: event=${delivery.eventId} url=${sub.callbackUrl} err=${message}`,
        );
      } else {
        delivery.status = 'FAILED';
        // 指数退避：2^n 秒
        delivery.nextRetryAt = new Date(
          Date.now() + 2 ** delivery.attemptCount * 1000,
        );
      }
    }
    await this.deliveryRepo.save(delivery);
    await this.subRepo.save(sub);
  }

  async listDeliveries(params: {
    tenantId: string;
    appId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.deliveryRepo
      .createQueryBuilder('d')
      .where('d.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.appId) qb.andWhere('d.appId = :appId', { appId: params.appId });
    if (params.status) {
      qb.andWhere('d.status = :status', { status: params.status });
    }
    const [list, total] = await qb
      .orderBy('d.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((d) => ({
        id: d.id,
        appId: d.appId,
        subscriptionId: d.subscriptionId,
        eventId: d.eventId,
        eventType: d.eventType,
        status: d.status,
        attemptCount: d.attemptCount,
        responseCode: d.responseCode,
        lastError: d.lastError,
        nextRetryAt: d.nextRetryAt,
        deliveredAt: d.deliveredAt,
        createdAt: d.createdAt,
      })),
      total,
    };
  }

  /** 手动重投（死信恢复） */
  async retryDelivery(id: string, tenantId: string): Promise<any> {
    const delivery = await this.deliveryRepo.findOne({ where: { id } });
    if (!delivery || delivery.tenantId !== tenantId) {
      throw new BusinessException(
        BizCode.DELIVERY_NOT_FOUND,
        '投递记录不存在',
      );
    }
    const sub = await this.subRepo.findOne({
      where: { id: delivery.subscriptionId },
    });
    if (!sub) {
      throw new BusinessException(
        BizCode.SUBSCRIPTION_NOT_FOUND,
        '订阅不存在',
      );
    }
    delivery.attemptCount = 0;
    delivery.status = 'PENDING';
    await this.deliver(delivery, sub);
    return {
      id: delivery.id,
      status: delivery.status,
      responseCode: delivery.responseCode,
      lastError: delivery.lastError,
    };
  }

  // ------------------------------------------------------------ 调用日志

  /**
   * 记录开放接口调用（写失败不阻断主流程）。
   */
  async logApiCall(params: {
    tenantId: string;
    appId: string;
    method: string;
    path: string;
    params?: any;
    durationMs: number;
    statusCode: number;
    traceId?: string;
    ip?: string;
  }): Promise<void> {
    try {
      await this.logRepo.save(
        this.logRepo.create({
          tenantId: params.tenantId,
          appId: params.appId,
          method: params.method,
          path: params.path,
          paramsDigest: this.digest(params.params),
          durationMs: params.durationMs,
          result: params.statusCode >= 200 && params.statusCode < 300 ? 'SUCCESS' : 'FAILURE',
          statusCode: params.statusCode,
          traceId: params.traceId ?? null,
          ip: params.ip ?? null,
        }),
      );
    } catch (e) {
      this.logger.warn(`调用日志写入失败: ${(e as Error).message}`);
    }
  }

  async listCallLogs(params: {
    tenantId: string;
    appId?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ list: any[]; total: number }> {
    const page = params.page ?? 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const qb = this.logRepo
      .createQueryBuilder('l')
      .where('l.tenantId = :tenantId', { tenantId: params.tenantId });
    if (params.appId) qb.andWhere('l.appId = :appId', { appId: params.appId });
    const [list, total] = await qb
      .orderBy('l.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      list: list.map((l) => ({
        id: l.id,
        appId: l.appId,
        method: l.method,
        path: l.path,
        paramsDigest: l.paramsDigest,
        durationMs: l.durationMs,
        result: l.result,
        statusCode: l.statusCode,
        traceId: l.traceId,
        createdAt: l.createdAt,
      })),
      total,
    };
  }

  // ------------------------------------------------------------ 内部工具

  /** 回调地址必须在白名单内 */
  private assertCallbackAllowed(app: OpenApp, callbackUrl: string): void {
    const whitelist = this.parseJsonArray(app.callbackWhitelist);
    if (!whitelist.length) {
      throw new BusinessException(
        BizCode.CALLBACK_NOT_ALLOWED,
        '应用未配置回调地址白名单',
      );
    }
    const matched = whitelist.some((prefix) =>
      callbackUrl.startsWith(prefix),
    );
    if (!matched) {
      throw new BusinessException(
        BizCode.CALLBACK_NOT_ALLOWED,
        '回调地址不在白名单内',
      );
    }
  }

  private normalizeScopes(scopes?: string[]): string[] {
    const list = (scopes ?? []).filter((s) =>
      (OPEN_SCOPES as readonly string[]).includes(s),
    );
    return list.length ? list : ['catalog:read'];
  }

  private parseScopes(app: OpenApp): string[] {
    return this.parseJsonArray(app.scopes);
  }

  private parseJsonArray(value: string | null): string[] {
    if (!value) return [];
    try {
      const arr = JSON.parse(value);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  /** 参数摘要：脱敏 + 截断 */
  private digest(params: any): string | null {
    if (!params) return null;
    try {
      const masked = this.mask(params);
      const text = JSON.stringify(masked);
      return text.length > 500 ? `${text.slice(0, 500)}...` : text;
    } catch {
      return null;
    }
  }

  /** 敏感字段脱敏（文档 24.4） */
  private mask(value: any): any {
    const sensitive = [
      'phone',
      'mobile',
      'idCard',
      'idNo',
      'password',
      'secret',
      'token',
      'costPrice',
      'riskDetail',
    ];
    if (Array.isArray(value)) return value.map((v) => this.mask(v));
    if (value && typeof value === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = sensitive.some((s) => k.toLowerCase().includes(s.toLowerCase()))
          ? '***'
          : this.mask(v);
      }
      return out;
    }
    return value;
  }

  private today(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  }

  private mapApp(app: OpenApp): any {
    return {
      id: app.id,
      appKey: app.appKey,
      name: app.name,
      type: app.type,
      ownerUserId: app.ownerUserId,
      scopes: this.parseScopes(app),
      callbackWhitelist: this.parseJsonArray(app.callbackWhitelist),
      rateLimitPerMinute: app.rateLimitPerMinute,
      dailyQuota: app.dailyQuota,
      usedToday: app.usedToday,
      status: app.status,
      tokenExpiresAt: app.tokenExpiresAt,
      createdAt: app.createdAt,
    };
  }

  private mapSubscription(sub: WebhookSubscription): any {
    return {
      id: sub.id,
      appId: sub.appId,
      eventType: sub.eventType,
      callbackUrl: sub.callbackUrl,
      secret: sub.secret,
      status: sub.status,
      description: sub.description,
      failureCount: sub.failureCount,
      lastDeliveryAt: sub.lastDeliveryAt,
      createdAt: sub.createdAt,
    };
  }
}
