import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { UserModule } from './user/user.module';
import { EventBus } from '../common/modules/mq/event-bus';
import { IdempotencyService } from '../common/modules/idempotency/idempotency.service';
import { DistributedLockService } from '../common/modules/lock/distributed-lock.service';
import {
  Spu,
  Sku,
  Category,
  Brand,
  Tenant,
  Stock,
  StockLock,
  StockChange,
  Warehouse,
  Stocktake,
  StockTransfer,
  Order,
  OrderItem,
  OrderLog,
  Payment,
  Refund,
  PaymentLog,
  Shipment,
  LogisticsTrack,
  Coupon,
  UserCoupon,
  Promotion,
  DiscountStackRule,
  AfterSale,
  ReturnReceipt,
  Address,
  Proposal,
  AiSession,
  AiMessage,
  Knowledge,
  AuditLog,
  Permission,
  Role,
  RolePermission,
  Org,
  User,
  ApiKey,
  OutboxMessage,
  Receivable,
  InvoiceProfile,
  FreightTemplate,
  Review,
  Notification,
  Ticket,
  Favorite,
  BrowsingHistory,
  OpenApp,
  WebhookSubscription,
  WebhookDelivery,
  ApiCallLog,
  CurrencyRate,
  TaxRule,
  SplitRule,
  SplitRecord,
  NotificationPreference,
  BehaviorEvent,
  ReviewSummary,
  ReviewQuestion,
} from '../database/entities';
import { CatalogService } from './catalog/catalog.service';
import { CatalogController } from './catalog/catalog.controller';
import { SearchService } from './search/search.service';
import { EmbeddingService } from './search/embedding.service';
import { CartService } from './cart/cart.service';
import { CartController } from './cart/cart.controller';
import { InventoryService } from './inventory/inventory.service';
import { InventoryController } from './inventory/inventory.controller';
import { OrderService } from './order/order.service';
import { OrderController } from './order/order.controller';
import { PaymentService } from './payment/payment.service';
import { PaymentController, RefundController } from './payment/payment.controller';
import { MockPaymentChannel } from './payment/channels/mock-payment.channel';
import { CreditPaymentChannel } from './payment/channels/credit-payment.channel';
import { WechatPaymentChannel } from './payment/channels/wechat-payment.channel';
import { AlipayPaymentChannel } from './payment/channels/alipay-payment.channel';
import { BalancePaymentChannel } from './payment/channels/balance-payment.channel';
import { PeriodPaymentChannel } from './payment/channels/period-payment.channel';
import { FulfillmentService } from './fulfillment/fulfillment.service';
import { FulfillmentController } from './fulfillment/fulfillment.controller';
import { FreightService } from './fulfillment/freight.service';
import { FreightController } from './fulfillment/freight.controller';
import { PromotionService } from './promotion/promotion.service';
import { PromotionController } from './promotion/promotion.controller';
import { AfterSaleService } from './aftersale/aftersale.service';
import { AfterSaleController } from './aftersale/aftersale.controller';
import { AddressController } from './user/address.controller';
import { UserContentService } from './user/user-content.service';
import {
  FavoriteController,
  BrowsingHistoryController,
  RecommendationController,
} from './user/user-content.controller';
import { AuditService } from './audit/audit.service';
import { AuditController } from './audit/audit.controller';
import { EventSubscriberService } from './events/event-subscriber.service';
import { EventController } from './events/event.controller';
import { DashboardService } from './dashboard/dashboard.service';
import { DashboardController } from './dashboard/dashboard.controller';
import { ProposalService } from './ai/proposal.service';
import { AiToolService } from './ai/ai-tool.service';
import { AiSessionService } from './ai/ai-session.service';
import { AiChatGateway } from './ai/ai-chat.gateway';
import {
  AiToolController,
  ProposalController,
  AiSessionController,
} from './ai/ai.controller';
import { SeedService } from '../database/seeds/seed.service';
import { B2BPurchaseService } from './b2b/b2b-purchase.service';
import { B2BPurchaseController } from './b2b/b2b-purchase.controller';
import { BillingService } from './billing/billing.service';
import { BillingController } from './billing/billing.controller';
import { RiskService } from './risk/risk.service';
import { RiskController } from './risk/risk.controller';
import { MerchantService } from './merchant/merchant.service';
import { MerchantController } from './merchant/merchant.controller';
import { ReviewService } from './review/review.service';
import { ReviewController } from './review/review.controller';
import { NotificationService } from './notification/notification.service';
import {
  NotificationController,
  TicketController,
} from './notification/notification.controller';
import { OpenPlatformService } from './openplatform/openplatform.service';
import { OpenPlatformSubscriber } from './openplatform/openplatform.subscriber';
import {
  OpenAppController,
  WebhookSubscriptionController,
  WebhookDeliveryController,
  OpenApiLogController,
  OpenEventController,
} from './openplatform/openplatform.controller';
import { CurrencyService } from './currency/currency.service';
import { CurrencyController } from './currency/currency.controller';
import { SplitService } from './billing/split.service';
import { SplitController, SplitRuleController } from './billing/split.controller';
import { InventoryWarningService } from './inventory/inventory-warning.service';
import { InventoryWarningController } from './inventory/inventory-warning.controller';
import { NotificationPreferenceController } from './notification/notification-preference.controller';
import { BehaviorService } from './user/behavior.service';
import { BehaviorController } from './user/behavior.controller';
import { ReviewAiService } from './review/review-ai.service';
import { ReviewAiController } from './review/review-ai.controller';

/**
 * 业务模块聚合：把各交易域服务装配到单一 Nest 应用中。
 * 服务间通过注入直接协作（等价于微服务内的 Feign 调用），
 * 事件协作通过 EventBus + Outbox。
 */
@Module({
  imports: [
    DatabaseModule,
    UserModule,
    TypeOrmModule.forFeature([
      Spu,
      Sku,
      Category,
      Brand,
      Tenant,
      Stock,
      StockLock,
      StockChange,
      Warehouse,
      Stocktake,
      StockTransfer,
      Order,
      OrderItem,
      OrderLog,
      Payment,
      Refund,
      PaymentLog,
      Shipment,
      LogisticsTrack,
      Coupon,
      UserCoupon,
      Promotion,
      DiscountStackRule,
      AfterSale,
      ReturnReceipt,
      Address,
      Proposal,
      AiSession,
      AiMessage,
      Knowledge,
      AuditLog,
      Permission,
      Role,
      RolePermission,
      Org,
      User,
      ApiKey,
      OutboxMessage,
      Receivable,
      InvoiceProfile,
      FreightTemplate,
      Review,
      Notification,
      Ticket,
      Favorite,
      BrowsingHistory,
      OpenApp,
      WebhookSubscription,
      WebhookDelivery,
      ApiCallLog,
      CurrencyRate,
      TaxRule,
      SplitRule,
      SplitRecord,
      NotificationPreference,
      BehaviorEvent,
      ReviewSummary,
      ReviewQuestion,
    ]),
  ],
  controllers: [
    CatalogController,
    CartController,
    InventoryController,
    OrderController,
    PaymentController,
    RefundController,
    FulfillmentController,
    FreightController,
    PromotionController,
    AfterSaleController,
    AddressController,
    FavoriteController,
    BrowsingHistoryController,
    RecommendationController,
    AuditController,
    EventController,
    DashboardController,
    AiToolController,
    ProposalController,
    AiSessionController,
    B2BPurchaseController,
    BillingController,
    RiskController,
    MerchantController,
    ReviewController,
    NotificationController,
    TicketController,
    OpenAppController,
    WebhookSubscriptionController,
    WebhookDeliveryController,
    OpenApiLogController,
    OpenEventController,
    CurrencyController,
    SplitController,
    SplitRuleController,
    InventoryWarningController,
    NotificationPreferenceController,
    BehaviorController,
    ReviewAiController,
  ],
  providers: [
    CatalogService,
    SearchService,
    EmbeddingService,
    CartService,
    InventoryService,
    OrderService,
    PaymentService,
    MockPaymentChannel,
    CreditPaymentChannel,
    WechatPaymentChannel,
    AlipayPaymentChannel,
    BalancePaymentChannel,
    PeriodPaymentChannel,
    FulfillmentService,
    FreightService,
    PromotionService,
    AfterSaleService,
    AuditService,
    DashboardService,
    ProposalService,
    AiToolService,
    AiSessionService,
    AiChatGateway,
    SeedService,
    B2BPurchaseService,
    BillingService,
    RiskService,
    MerchantService,
    ReviewService,
    NotificationService,
    UserContentService,
    EventSubscriberService,
    OpenPlatformService,
    OpenPlatformSubscriber,
    CurrencyService,
    SplitService,
    InventoryWarningService,
    BehaviorService,
    ReviewAiService,
  ],
  exports: [
    CatalogService,
    SearchService,
    CartService,
    InventoryService,
    OrderService,
    PaymentService,
    FulfillmentService,
    FreightService,
    PromotionService,
    AfterSaleService,
    AuditService,
    ProposalService,
    AiToolService,
    AiSessionService,
    B2BPurchaseService,
    BillingService,
    ReviewService,
    NotificationService,
    UserContentService,
  ],
})
export class BusinessModule {}
