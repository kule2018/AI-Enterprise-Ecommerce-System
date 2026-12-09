import { OutboxMessage } from './outbox-message.entity';
import { DeadLetter } from './mq.dead-letter.entity';
import { Tenant } from './user.tenant.entity';
import { Org } from './user.org.entity';
import { Role } from './user.role.entity';
import { Permission } from './user.permission.entity';
import { RolePermission } from './user.role-permission.entity';
import { User } from './user.user.entity';
import { ApiKey } from './user.api-key.entity';
import { AuditLog } from './audit.audit-log.entity';
import { Category } from './catalog.category.entity';
import { Brand } from './catalog.brand.entity';
import { Spu } from './catalog.spu.entity';
import { Sku } from './catalog.sku.entity';
import { FreightTemplate } from './catalog.freight-template.entity';
import { Stock } from './inventory.stock.entity';
import { StockLock } from './inventory.stock-lock.entity';
import { StockChange } from './inventory.stock-change.entity';
import { Warehouse } from './inventory.warehouse.entity';
import { Stocktake } from './inventory.stocktake.entity';
import { StockTransfer } from './inventory.stock-transfer.entity';
import { Order } from './order.order.entity';
import { OrderItem } from './order.order-item.entity';
import { OrderLog } from './order.order-log.entity';
import { Payment } from './payment.payment.entity';
import { Refund } from './payment.refund.entity';
import { PaymentLog } from './payment.payment-log.entity';
import { Shipment } from './fulfillment.shipment.entity';
import { LogisticsTrack } from './fulfillment.logistics.entity';
import { Coupon } from './promotion.coupon.entity';
import { UserCoupon } from './promotion.user-coupon.entity';
import { Promotion } from './promotion.promotion.entity';
import { DiscountStackRule } from './promotion.stack-rule.entity';
import { AfterSale } from './aftersale.after-sale.entity';
import { ReturnReceipt } from './aftersale.return-receipt.entity';
import { Address } from './user.address.entity';
import { Favorite } from './user.favorite.entity';
import { BrowsingHistory } from './user.browsing-history.entity';
import { Proposal } from './ai.proposal.entity';
import { AiSession } from './ai.session.entity';
import { AiMessage } from './ai.message.entity';
import { Knowledge } from './ai.knowledge.entity';
import { FavoriteList } from './b2b.favorite-list.entity';
import { FavoriteItem } from './b2b.favorite-item.entity';
import { Inquiry } from './b2b.inquiry.entity';
import { Quotation } from './b2b.quotation.entity';
import { Settlement } from './b2b.settlement.entity';
import { Invoice } from './b2b.invoice.entity';
import { InvoiceProfile } from './b2b.invoice-profile.entity';
import { Contract } from './b2b.contract.entity';
import { Merchant } from './merchant.merchant.entity';
import { Blacklist } from './risk.blacklist.entity';
import { RiskRule } from './risk.rule.entity';
import { RiskRecord } from './risk.record.entity';
import { Reconciliation } from './billing.reconciliation.entity';
import { Receivable } from './billing.receivable.entity';
import { Review } from './review.review.entity';
import { Notification } from './notify.notification.entity';
import { Ticket } from './notify.ticket.entity';
import { OpenApp } from './openplatform.app.entity';
import { WebhookSubscription } from './openplatform.webhook-subscription.entity';
import { WebhookDelivery } from './openplatform.webhook-delivery.entity';
import { ApiCallLog } from './openplatform.api-call-log.entity';
import { CurrencyRate } from './common.currency-rate.entity';
import { TaxRule } from './common.tax-rule.entity';
import { SplitRule } from './billing.split-rule.entity';
import { SplitRecord } from './billing.split-record.entity';
import { NotificationPreference } from './notify.notification-preference.entity';
import { BehaviorEvent } from './user.behavior-event.entity';
import { ReviewSummary } from './review.review-summary.entity';
import { ReviewQuestion } from './review.review-question.entity';

/** 全部实体（TypeORM 注册） */
export const ALL_ENTITIES = [
  OutboxMessage,
  DeadLetter,
  Tenant,
  Org,
  Role,
  Permission,
  RolePermission,
  User,
  ApiKey,
  AuditLog,
  Category,
  Brand,
  Spu,
  Sku,
  FreightTemplate,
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
  Favorite,
  BrowsingHistory,
  Proposal,
  AiSession,
  AiMessage,
  Knowledge,
  FavoriteList,
  FavoriteItem,
  Inquiry,
  Quotation,
  Settlement,
  Invoice,
  InvoiceProfile,
  Contract,
  Merchant,
  Blacklist,
  RiskRule,
  RiskRecord,
  Reconciliation,
  Receivable,
  Review,
  Notification,
  Ticket,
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
];

export {
  OutboxMessage,
  DeadLetter,
  Tenant,
  Org,
  Role,
  Permission,
  RolePermission,
  User,
  ApiKey,
  AuditLog,
  Category,
  Brand,
  Spu,
  Sku,
  FreightTemplate,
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
  Favorite,
  BrowsingHistory,
  Proposal,
  AiSession,
  AiMessage,
  Knowledge,
  FavoriteList,
  FavoriteItem,
  Inquiry,
  Quotation,
  Settlement,
  Invoice,
  InvoiceProfile,
  Contract,
  Merchant,
  Blacklist,
  RiskRule,
  RiskRecord,
  Reconciliation,
  Receivable,
  Review,
  Notification,
  Ticket,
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
};
