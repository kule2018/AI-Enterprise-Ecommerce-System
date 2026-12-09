import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../entities/user.tenant.entity';
import { Org } from '../entities/user.org.entity';
import { Role } from '../entities/user.role.entity';
import { Permission } from '../entities/user.permission.entity';
import { RolePermission } from '../entities/user.role-permission.entity';
import { User } from '../entities/user.user.entity';
import { Category } from '../entities/catalog.category.entity';
import { Brand } from '../entities/catalog.brand.entity';
import { Spu } from '../entities/catalog.spu.entity';
import { Sku } from '../entities/catalog.sku.entity';
import { Warehouse } from '../entities/inventory.warehouse.entity';
import { Stock } from '../entities/inventory.stock.entity';
import { Coupon } from '../entities/promotion.coupon.entity';
import { Promotion } from '../entities/promotion.promotion.entity';
import { Merchant } from '../entities/merchant.merchant.entity';
import { RiskRule } from '../entities/risk.rule.entity';
import { Blacklist } from '../entities/risk.blacklist.entity';
import { FavoriteList } from '../entities/b2b.favorite-list.entity';
import { FavoriteItem } from '../entities/b2b.favorite-item.entity';
import { Inquiry } from '../entities/b2b.inquiry.entity';
import { Quotation } from '../entities/b2b.quotation.entity';
import { Settlement } from '../entities/b2b.settlement.entity';
import { Invoice } from '../entities/b2b.invoice.entity';
import { Contract } from '../entities/b2b.contract.entity';
import { Reconciliation } from '../entities/billing.reconciliation.entity';
import { Knowledge } from '../entities/ai.knowledge.entity';
import { BusinessModel, UserStatus } from '../../common/constants/enums';
import { hashPassword } from '../../common/utils/crypto';
import { yuanToCents } from '../../common/utils/money';
import { generateBizNo } from '../../common/utils/id';

const PERMISSIONS: Array<{
  code: string;
  name: string;
  type: string;
  route?: string;
  parentCode?: string;
  sort: number;
  hidden?: boolean;
}> = [
  { code: 'dashboard:view', name: '数据看板', type: 'MENU', route: 'dashboard', sort: 1 },
  { code: 'catalog:list', name: '商品管理', type: 'MENU', route: 'catalog', sort: 10 },
  { code: 'product:create', name: '创建商品', type: 'API', parentCode: 'catalog:list', sort: 11 },
  { code: 'product:update', name: '编辑商品', type: 'API', parentCode: 'catalog:list', sort: 12 },
  { code: 'product:audit', name: '商品审核', type: 'API', parentCode: 'catalog:list', sort: 13 },
  { code: 'category:create', name: '创建类目', type: 'API', parentCode: 'catalog:list', sort: 14 },
  { code: 'category:update', name: '编辑类目', type: 'API', parentCode: 'catalog:list', sort: 15 },
  { code: 'brand:create', name: '创建品牌', type: 'API', parentCode: 'catalog:list', sort: 16 },
  { code: 'order:list', name: '订单管理', type: 'MENU', route: 'order', sort: 20 },
  { code: 'refund:audit', name: '退款审核', type: 'API', parentCode: 'order:list', sort: 21 },
  { code: 'aftersale:audit', name: '售后审核', type: 'API', parentCode: 'order:list', sort: 22 },
  { code: 'payment:list', name: '支付单管理', type: 'API', parentCode: 'order:list', sort: 23 },
  { code: 'payment:channel', name: '支付方式配置', type: 'API', parentCode: 'order:list', sort: 24 },
  { code: 'receivable:list', name: '账期应收台账', type: 'API', parentCode: 'order:list', sort: 25 },
  { code: 'receivable:settle', name: '账期应收核销', type: 'API', parentCode: 'order:list', sort: 26 },
  { code: 'inventory:list', name: '库存管理', type: 'MENU', route: 'inventory', sort: 30 },
  { code: 'inventory:create', name: '新建仓库', type: 'API', parentCode: 'inventory:list', sort: 31 },
  { code: 'inventory:adjust', name: '调整库存', type: 'API', parentCode: 'inventory:list', sort: 32 },
  { code: 'fulfillment:list', name: '履约管理', type: 'MENU', route: 'fulfillment', sort: 40 },
  { code: 'fulfillment:ship', name: '发货操作', type: 'API', parentCode: 'fulfillment:list', sort: 41 },
  { code: 'fulfillment:route', name: '履约路由', type: 'API', parentCode: 'fulfillment:list', sort: 42 },
  { code: 'fulfillment:monitor', name: '履约监控', type: 'API', parentCode: 'fulfillment:list', sort: 43 },
  { code: 'promotion:list', name: '营销管理', type: 'MENU', route: 'promotion', sort: 50 },
  { code: 'promotion:create', name: '创建活动', type: 'API', parentCode: 'promotion:list', sort: 51 },
  { code: 'user:list', name: '用户管理', type: 'MENU', route: 'user', sort: 60 },
  { code: 'user:create', name: '创建用户', type: 'API', parentCode: 'user:list', sort: 61 },
  { code: 'user:update', name: '编辑用户', type: 'API', parentCode: 'user:list', sort: 62 },
  { code: 'user:delete', name: '删除用户', type: 'API', parentCode: 'user:list', sort: 63 },
  { code: 'role:list', name: '角色管理', type: 'MENU', route: 'role', sort: 70 },
  { code: 'role:create', name: '创建角色', type: 'API', parentCode: 'role:list', sort: 71 },
  { code: 'role:update', name: '角色授权', type: 'API', parentCode: 'role:list', sort: 72 },
  { code: 'permission:list', name: '权限列表', type: 'API', route: 'permission', sort: 73 },
  { code: 'org:list', name: '组织架构', type: 'MENU', route: 'org', sort: 80 },
  { code: 'org:create', name: '创建组织', type: 'API', parentCode: 'org:list', sort: 81 },
  { code: 'tenant:list', name: '租户管理', type: 'MENU', route: 'tenant', sort: 90 },
  { code: 'apikey:list', name: 'API Key', type: 'MENU', route: 'apikey', sort: 91 },
  { code: 'apikey:create', name: '创建 Key', type: 'API', parentCode: 'apikey:list', sort: 92 },
  { code: 'apikey:revoke', name: '吊销 Key', type: 'API', parentCode: 'apikey:list', sort: 93 },
  { code: 'audit:list', name: '审计日志', type: 'MENU', route: 'audit', sort: 100 },
  { code: 'ai:knowledge', name: 'AI 知识库', type: 'MENU', route: 'knowledge', sort: 110 },
  { code: 'proposal:audit', name: 'AI 提案审批', type: 'API', parentCode: 'ai:knowledge', sort: 111 },

  // ---------------- 企业采购 / B2B（文档 11.2）
  { code: 'b2b:list', name: '企业采购', type: 'MENU', route: 'b2b', sort: 120 },
  { code: 'b2b:quote', name: '询报价管理', type: 'API', parentCode: 'b2b:list', sort: 121 },
  { code: 'b2b:contract', name: '合同管理', type: 'API', parentCode: 'b2b:list', sort: 122 },
  { code: 'b2b:credit', name: '授信额度管理', type: 'API', parentCode: 'b2b:list', sort: 123 },
  { code: 'invoice:list', name: '发票管理', type: 'API', parentCode: 'b2b:list', sort: 124 },
  { code: 'invoice:issue', name: '开票签发', type: 'API', parentCode: 'b2b:list', sort: 125 },
  { code: 'invoice:apply', name: '申请发票', type: 'API', parentCode: 'b2b:list', sort: 126 },

  // ---------------- 商家 / 供应商（文档 11.3）
  { code: 'merchant:list', name: '商家管理', type: 'MENU', route: 'merchant', sort: 130 },
  { code: 'merchant:audit', name: '入驻审核', type: 'API', parentCode: 'merchant:list', sort: 131 },
  { code: 'merchant:product', name: '商家商品管理', type: 'API', parentCode: 'merchant:list', sort: 132 },
  { code: 'merchant:fulfillment', name: '商家履约处理', type: 'API', parentCode: 'merchant:list', sort: 133 },
  { code: 'merchant:aftersale', name: '商家售后协同', type: 'API', parentCode: 'merchant:list', sort: 134 },

  // ---------------- 风控（文档 11.4）
  { code: 'risk:list', name: '风控管理', type: 'MENU', route: 'risk', sort: 140 },
  { code: 'risk:create', name: '新增风控规则', type: 'API', parentCode: 'risk:list', sort: 141 },
  { code: 'risk:update', name: '编辑风控规则', type: 'API', parentCode: 'risk:list', sort: 142 },
  { code: 'risk:remove', name: '删除风控规则', type: 'API', parentCode: 'risk:list', sort: 143 },
  { code: 'risk:evaluate', name: '风控试算', type: 'API', parentCode: 'risk:list', sort: 144 },
  { code: 'risk:audit', name: '风险交易审核', type: 'API', parentCode: 'risk:list', sort: 145 },

  // ---------------- 对账与结算（文档 11.6）
  { code: 'billing:list', name: '对账中心', type: 'MENU', route: 'settlement', sort: 150 },
  { code: 'billing:reconcile', name: '执行对账', type: 'API', parentCode: 'billing:list', sort: 151 },
  { code: 'settlement:list', name: '结算单列表', type: 'API', parentCode: 'billing:list', sort: 152 },
  { code: 'settlement:create', name: '生成结算单', type: 'API', parentCode: 'billing:list', sort: 153 },
  { code: 'settlement:confirm', name: '确认结算单', type: 'API', parentCode: 'billing:list', sort: 154 },
  { code: 'settlement:pay', name: '结算打款', type: 'API', parentCode: 'billing:list', sort: 155 },

  // ---------------- 评价体系（文档 21 章）
  { code: 'review:list', name: '评价管理', type: 'MENU', route: 'review', sort: 160 },
  { code: 'review:audit', name: '评价审核', type: 'API', parentCode: 'review:list', sort: 161 },
  { code: 'review:reply', name: '评价回复', type: 'API', parentCode: 'review:list', sort: 162 },

  // ---------------- 通知与客服工单（文档 22 章）
  { code: 'notify:list', name: '通知记录', type: 'MENU', route: 'notification', sort: 170 },
  { code: 'ticket:list', name: '客服工单', type: 'MENU', route: 'ticket', sort: 171 },
  { code: 'ticket:handle', name: '工单处理', type: 'API', parentCode: 'ticket:list', sort: 172 },

  // ---------------- 运费模板与订单拆单（文档 19 章）
  { code: 'freight:list', name: '运费模板', type: 'MENU', route: 'freight', sort: 180 },
  { code: 'freight:manage', name: '运费模板维护', type: 'API', parentCode: 'freight:list', sort: 181 },

  // ---------------- 开放平台与生态集成（文档 24 章）
  { code: 'openplatform:list', name: '开放平台', type: 'MENU', route: 'openplatform', sort: 190 },
  { code: 'openplatform:manage', name: '开放应用与 Webhook 管理', type: 'API', parentCode: 'openplatform:list', sort: 191 },

  // ---------------- 多币种与跨境税费（文档 27 章）
  { code: 'currency:list', name: '多币种与税率', type: 'MENU', route: 'currency', sort: 200 },
  { code: 'currency:manage', name: '汇率与税费维护', type: 'API', parentCode: 'currency:list', sort: 201 },

  // ---------------- 多级分账、库存预警、行为与评价 AI（文档 19/21/23/28 章）
  { code: 'split:list', name: '分账记录', type: 'MENU', route: 'split', sort: 210 },
  { code: 'split:manage', name: '分账规则与确认', type: 'API', parentCode: 'split:list', sort: 211 },
  { code: 'inventory:warning', name: '库存预警', type: 'API', parentCode: 'inventory:list', sort: 212 },
  { code: 'behavior:track', name: '行为事件上报', type: 'API', sort: 213 },
  { code: 'behavior:list', name: '行为事件查询', type: 'API', sort: 214 },
  { code: 'review:ask', name: '评价问答', type: 'API', parentCode: 'review:list', sort: 215 },
  { code: 'review:manage', name: '评价摘要维护', type: 'API', parentCode: 'review:list', sort: 216 },
];

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);
  private seeded = false;

  constructor(
    @InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>,
    @InjectRepository(Org) private readonly orgRepo: Repository<Org>,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepo: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepo: Repository<RolePermission>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Brand) private readonly brandRepo: Repository<Brand>,
    @InjectRepository(Spu) private readonly spuRepo: Repository<Spu>,
    @InjectRepository(Sku) private readonly skuRepo: Repository<Sku>,
    @InjectRepository(Warehouse)
    private readonly warehouseRepo: Repository<Warehouse>,
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(Coupon) private readonly couponRepo: Repository<Coupon>,
    @InjectRepository(Promotion)
    private readonly promotionRepo: Repository<Promotion>,
    @InjectRepository(Merchant)
    private readonly merchantRepo: Repository<Merchant>,
    @InjectRepository(RiskRule) private readonly riskRuleRepo: Repository<RiskRule>,
    @InjectRepository(Blacklist)
    private readonly blacklistRepo: Repository<Blacklist>,
    @InjectRepository(FavoriteList)
    private readonly favoriteListRepo: Repository<FavoriteList>,
    @InjectRepository(FavoriteItem)
    private readonly favoriteItemRepo: Repository<FavoriteItem>,
    @InjectRepository(Inquiry) private readonly inquiryRepo: Repository<Inquiry>,
    @InjectRepository(Quotation)
    private readonly quotationRepo: Repository<Quotation>,
    @InjectRepository(Settlement)
    private readonly settlementRepo: Repository<Settlement>,
    @InjectRepository(Invoice) private readonly invoiceRepo: Repository<Invoice>,
    @InjectRepository(Contract) private readonly contractRepo: Repository<Contract>,
    @InjectRepository(Reconciliation)
    private readonly reconRepo: Repository<Reconciliation>,
    @InjectRepository(Knowledge)
    private readonly knowledgeRepo: Repository<Knowledge>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.run();
  }

  async run(): Promise<void> {
    if (this.seeded) return;
    try {
      await this.seed();
      this.seeded = true;
      this.logger.log('种子数据初始化完成');
    } catch (e) {
      this.logger.error(`种子数据初始化失败: ${(e as Error).message}`);
    }
  }

  private async seed(): Promise<void> {
    // ---------------------------------------------------------- 租户
    let tenant = await this.tenantRepo.findOne({ where: { code: 'default' } });
    if (!tenant) {
      tenant = await this.tenantRepo.save(
        this.tenantRepo.create({
          code: 'default',
          name: '默认商城',
          businessModel: BusinessModel.B2C,
          status: 'ACTIVE',
          aiQuota: 100000,
          contactName: '平台运营',
          contactPhone: '13800000000',
        }),
      );
      this.logger.log(`创建租户: ${tenant.code}`);
    }

    // ---------------------------------------------------------- 权限
    const permMap = new Map<string, Permission>();
    for (const p of PERMISSIONS) {
      let perm = await this.permissionRepo.findOne({
        where: { tenantId: tenant.id, code: p.code },
      });
      if (!perm) {
        perm = await this.permissionRepo.save(
          this.permissionRepo.create({
            tenantId: tenant.id,
            code: p.code,
            name: p.name,
            type: p.type,
            route: p.route ?? null,
            parentCode: p.parentCode ?? null,
            sort: p.sort,
            hidden: p.hidden ?? false,
          }),
        );
      }
      permMap.set(p.code, perm);
    }

    // ---------------------------------------------------------- 组织
    let org = await this.orgRepo.findOne({
      where: { tenantId: tenant.id, name: '平台总部' },
    });
    if (!org) {
      org = await this.orgRepo.save(
        this.orgRepo.create({
          tenantId: tenant.id,
          name: '平台总部',
          code: 'HQ',
          level: 1,
          type: 'ORG',
          status: 'ACTIVE',
        }),
      );
    }

    // ---------------------------------------------------------- 角色
    const adminRole = await this.ensureRole(tenant.id, 'ADMIN', '超级管理员', 'ALL');
    const opRole = await this.ensureRole(tenant.id, 'OPERATOR', '运营人员', 'TENANT');
    const buyerRole = await this.ensureRole(tenant.id, 'BUYER', '企业采购', 'ORG');
    const consumerRole = await this.ensureRole(tenant.id, 'CONSUMER', '消费者', 'SELF');
    const merchantRole = await this.ensureRole(tenant.id, 'MERCHANT', '商家运营', 'ORG');
    const auditorRole = await this.ensureRole(tenant.id, 'AUDITOR', '风控审核', 'TENANT');

    await this.bindPermissions(adminRole.id, tenant.id, permMap, []);
    await this.bindPermissions(
      opRole.id,
      tenant.id,
      permMap,
      PERMISSIONS.map((p) => p.code),
    );
    await this.bindPermissions(
      buyerRole.id,
      tenant.id,
      permMap,
      [
        'dashboard:view',
        'order:list',
        'catalog:list',
        'promotion:list',
        'b2b:list',
        'invoice:apply',
        'invoice:list',
        'b2b:contract',
        'b2b:credit',
        'payment:list',
        'receivable:list',
      ],
    );
    await this.bindPermissions(
      consumerRole.id,
      tenant.id,
      permMap,
      ['catalog:list'],
    );
    await this.bindPermissions(
      merchantRole.id,
      tenant.id,
      permMap,
      [
        'catalog:list',
        'order:list',
        'fulfillment:list',
        'fulfillment:ship',
        'fulfillment:route',
        'merchant:list',
        'merchant:product',
        'merchant:fulfillment',
        'merchant:aftersale',
        'aftersale:audit',
      ],
    );
    await this.bindPermissions(
      auditorRole.id,
      tenant.id,
      permMap,
      [
        'dashboard:view',
        'order:list',
        'risk:list',
        'risk:evaluate',
        'risk:audit',
        'refund:audit',
        'aftersale:audit',
        'audit:list',
        'billing:list',
        'billing:reconcile',
      ],
    );

    // ---------------------------------------------------------- 用户
    await this.ensureUser(tenant.id, org.id, {
      username: 'admin',
      nickname: '超级管理员',
      password: 'Admin@123',
      roleIds: [adminRole.id],
      userType: 'ADMIN',
    });
    await this.ensureUser(tenant.id, org.id, {
      username: 'operator',
      nickname: '运营专员',
      password: 'Oper@123',
      roleIds: [opRole.id],
      userType: 'OPERATOR',
    });
    await this.ensureUser(tenant.id, org.id, {
      username: 'buyer',
      nickname: '企业采购员',
      password: 'Buyer@123',
      roleIds: [buyerRole.id],
      userType: 'BUYER',
      memberLevel: 3,
    });
    await this.ensureUser(tenant.id, org.id, {
      username: 'consumer',
      nickname: '消费者',
      password: 'User@123',
      roleIds: [consumerRole.id],
      userType: 'CONSUMER',
    });
    const merchantUser = await this.ensureUser(tenant.id, org.id, {
      username: 'merchant',
      nickname: '自营商家运营',
      password: 'Merch@123',
      roleIds: [merchantRole.id],
      userType: 'MERCHANT',
    });
    await this.ensureUser(tenant.id, org.id, {
      username: 'auditor',
      nickname: '风控审核员',
      password: 'Audit@123',
      roleIds: [auditorRole.id],
      userType: 'AUDITOR',
    });

    // ---------------------------------------------------------- 类目
    const existingCats = await this.categoryRepo.count({
      where: { tenantId: tenant.id },
    });
    if (existingCats === 0) {
      const electronics = await this.categoryRepo.save(
        this.categoryRepo.create({
          tenantId: tenant.id,
          name: '数码电器',
          code: 'digital',
          level: 1,
          sort: 1,
          status: 'ACTIVE',
        }),
      );
      const phones = await this.categoryRepo.save(
        this.categoryRepo.create({
          tenantId: tenant.id,
          name: '手机通讯',
          code: 'phone',
          parentId: electronics.id,
          level: 2,
          sort: 1,
          status: 'ACTIVE',
        }),
      );
      await this.categoryRepo.save(
        this.categoryRepo.create({
          tenantId: tenant.id,
          name: '电脑办公',
          code: 'office',
          parentId: electronics.id,
          level: 2,
          sort: 2,
          status: 'ACTIVE',
        }),
      );
      await this.categoryRepo.save(
        this.categoryRepo.create({
          tenantId: tenant.id,
          name: '家用电器',
          code: 'appliance',
          level: 1,
          sort: 2,
          status: 'ACTIVE',
        }),
      );
      this.logger.log(`创建类目 ${phones.id}`);
    }

    const categories = await this.categoryRepo.find({
      where: { tenantId: tenant.id },
    });
    const digitalCat = categories.find((c) => c.code === 'digital');
    const phoneCat = categories.find((c) => c.code === 'phone');

    // ---------------------------------------------------------- 品牌
    if ((await this.brandRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      await this.brandRepo.save([
        this.brandRepo.create({
          tenantId: tenant.id,
          name: '星耀科技',
          status: 'ACTIVE',
        }),
        this.brandRepo.create({
          tenantId: tenant.id,
          name: '云启',
          status: 'ACTIVE',
        }),
        this.brandRepo.create({
          tenantId: tenant.id,
          name: '锐达',
          status: 'ACTIVE',
        }),
      ]);
    }
    const brands = await this.brandRepo.find({
      where: { tenantId: tenant.id },
    });

    // ---------------------------------------------------------- 仓库
    let warehouses = await this.warehouseRepo.find({
      where: { tenantId: tenant.id },
    });
    if (!warehouses.length) {
      warehouses = await this.warehouseRepo.save([
        this.warehouseRepo.create({
          tenantId: tenant.id,
          name: '华东仓',
          code: 'WH-EAST',
          province: '上海市',
          city: '上海市',
          district: '浦东新区',
          address: '上海市浦东新区物流园 1 号',
          deliveryHours: 24,
          deliveryCost: String(yuanToCents(10)),
          priority: 1,
          status: 'ACTIVE',
        }),
        this.warehouseRepo.create({
          tenantId: tenant.id,
          name: '华南仓',
          code: 'WH-SOUTH',
          province: '广东省',
          city: '深圳市',
          district: '宝安区',
          address: '深圳市宝安区物流中心 2 号',
          deliveryHours: 36,
          deliveryCost: String(yuanToCents(12)),
          priority: 2,
          status: 'ACTIVE',
        }),
      ]);
    }

    // ---------------------------------------------------------- 商品
    if ((await this.spuRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      const products = [
        {
          title: '星耀 X7 智能手机 5G 全网通',
          subTitle: '骁龙旗舰芯片，徕卡影像',
          categoryId: phoneCat?.id ?? digitalCat?.id,
          brandId: brands[0]?.id,
          marketPrice: 4999,
          attributes: {
            屏幕: '6.7 英寸 OLED',
            内存: '12GB+256GB',
            电池: '5000mAh',
          },
          specDefinition: [
            { name: '颜色', values: ['曜石黑', '月光白', '远山青'] },
            { name: '版本', values: ['12+256', '16+512'] },
          ],
          skus: [
            { name: '曜石黑 12+256', specs: { 颜色: '曜石黑', 版本: '12+256' }, price: 4299, stock: 100 },
            { name: '月光白 12+256', specs: { 颜色: '月光白', 版本: '12+256' }, price: 4299, stock: 80 },
            { name: '远山青 16+512', specs: { 颜色: '远山青', 版本: '16+512' }, price: 5299, stock: 50 },
          ],
        },
        {
          title: '云启 Pro 13 轻薄笔记本 办公本',
          subTitle: '2.8K 高色域屏，70Wh 长续航',
          categoryId: categories.find((c) => c.code === 'office')?.id,
          brandId: brands[1]?.id,
          marketPrice: 6999,
          attributes: {
            处理器: '新一代八核',
            内存: '16GB',
            硬盘: '1TB SSD',
          },
          specDefinition: [{ name: '配置', values: ['i5/16G/1T', 'i7/32G/1T'] }],
          skus: [
            { name: 'i5/16G/1T', specs: { 配置: 'i5/16G/1T' }, price: 5499, stock: 60 },
            { name: 'i7/32G/1T', specs: { 配置: 'i7/32G/1T' }, price: 6999, stock: 30 },
          ],
        },
        {
          title: '锐达 空气循环扇 静音落地扇',
          subTitle: '直流变频，24 小时低噪运行',
          categoryId: categories.find((c) => c.code === 'appliance')?.id,
          brandId: brands[2]?.id,
          marketPrice: 899,
          attributes: { 功率: '65W', 覆盖: '20㎡' },
          specDefinition: [{ name: '款式', values: ['标准版', '智能版'] }],
          skus: [
            { name: '标准版', specs: { 款式: '标准版' }, price: 699, stock: 200 },
            { name: '智能版', specs: { 款式: '智能版' }, price: 899, stock: 150 },
          ],
        },
        {
          title: '星耀 智能手表 GT4 蓝牙通话',
          subTitle: '血氧心率监测，14 天续航',
          categoryId: digitalCat?.id,
          brandId: brands[0]?.id,
          marketPrice: 1599,
          attributes: { 表盘: '1.43 英寸 AMOLED', 防水: '5ATM' },
          specDefinition: [{ name: '表带', values: ['氟橡胶', '真皮'] }],
          skus: [
            { name: '氟橡胶表带', specs: { 表带: '氟橡胶' }, price: 1299, stock: 300 },
            { name: '真皮表带', specs: { 表带: '真皮' }, price: 1499, stock: 120 },
          ],
        },
      ];

      for (const p of products) {
        const minPrice = Math.min(...p.skus.map((s) => s.price));
        const spu = await this.spuRepo.save(
          this.spuRepo.create({
            tenantId: tenant.id,
            title: p.title,
            subTitle: p.subTitle,
            categoryId: p.categoryId,
            brandId: p.brandId,
            description: `${p.title}。${p.subTitle}。本商品由平台自营发货，支持 7 天无理由退换货，全国联保。`,
            images: JSON.stringify([
              `https://placehold.co/600x600/1f2937/ffffff?text=${encodeURIComponent(p.title.slice(0, 8))}`,
            ]),
            specDefinition: JSON.stringify(p.specDefinition),
            attributes: JSON.stringify(p.attributes),
            marketPrice: String(yuanToCents(p.marketPrice)),
            minPrice: String(yuanToCents(minPrice)),
            sales: Math.floor(Math.random() * 500),
            auditStatus: 'APPROVED',
            status: 'ON_SALE',
            publishedAt: new Date(),
          }),
        );

        for (const s of p.skus) {
          const sku = await this.skuRepo.save(
            this.skuRepo.create({
              tenantId: tenant.id,
              spuId: spu.id,
              name: s.name,
              specs: JSON.stringify(s.specs),
              price: String(yuanToCents(s.price)),
              costPrice: String(yuanToCents(s.price * 0.7)),
              marketPrice: String(yuanToCents(p.marketPrice)),
              stock: s.stock,
              barcode: `SKU${Math.random().toString(36).slice(2, 12).toUpperCase()}`,
              image: null,
              status: 'ACTIVE',
            }),
          );

          // 初始化库存到两个仓库
          for (const wh of warehouses) {
            await this.stockRepo.save(
              this.stockRepo.create({
                tenantId: tenant.id,
                skuId: sku.id,
                warehouseId: wh.id,
                available: Math.floor(s.stock / warehouses.length),
                reserved: 0,
                sold: 0,
                safetyStock: 5,
              }),
            );
          }
        }
      }
      this.logger.log(`创建商品 ${products.length} 组`);
    }

    // ---------------------------------------------------------- 营销
    if ((await this.couponRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      await this.couponRepo.save([
        this.couponRepo.create({
          tenantId: tenant.id,
          name: '新人满减券',
          type: 'FULL_REDUCTION',
          amount: String(yuanToCents(50)),
          thresholdAmount: String(yuanToCents(200)),
          totalQuantity: 1000,
          startAt: new Date(),
          endAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
          status: 'ACTIVE',
        }),
        this.couponRepo.create({
          tenantId: tenant.id,
          name: '数码专享 9 折券',
          type: 'DISCOUNT',
          discountRate: 90,
          amount: '0',
          thresholdAmount: String(yuanToCents(1000)),
          totalQuantity: 500,
          startAt: new Date(),
          endAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
          status: 'ACTIVE',
        }),
      ]);
    }

    if ((await this.promotionRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      await this.promotionRepo.save([
        this.promotionRepo.create({
          tenantId: tenant.id,
          name: '全品类满 1000 减 100',
          type: 'FULL_REDUCTION',
          thresholdAmount: String(yuanToCents(1000)),
          reductionAmount: String(yuanToCents(100)),
          startAt: new Date(),
          endAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
          status: 'ACTIVE',
        }),
        // 会员价：V2 及以上会员享 95 折（普通会员不命中，不影响基础订单）
        this.promotionRepo.create({
          tenantId: tenant.id,
          name: 'V2 会员专享价',
          type: 'MEMBER_PRICE',
          thresholdAmount: '0',
          discountRate: 95,
          rules: JSON.stringify({ minLevel: 2 }),
          startAt: new Date(),
          endAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
          status: 'ACTIVE',
        }),
        // 批量折扣：满 10 件 9 折、满 20 件 85 折
        this.promotionRepo.create({
          tenantId: tenant.id,
          name: '批量采购阶梯折扣',
          type: 'BATCH_DISCOUNT',
          thresholdAmount: '0',
          discountRate: 100,
          rules: JSON.stringify({
            tiers: [
              { minQuantity: 10, discountRate: 90 },
              { minQuantity: 20, discountRate: 85 },
            ],
          }),
          startAt: new Date(),
          endAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
          status: 'ACTIVE',
        }),
      ]);
    }

    await this.seedBusinessModules(tenant, merchantUser);
  }

  /**
   * 新模块种子数据：B2B 企业采购 / 商家 / 风控 / 对账结算 / 知识库。
   * 保证 B2B、商家、风控、结算等后台页首屏有数据可演示。
   */
  private async seedBusinessModules(
    tenant: Tenant,
    merchantUser: User,
  ): Promise<void> {
    // ---------------------------------------------------------- 商家
    let merchant = await this.merchantRepo.findOne({
      where: { tenantId: tenant.id, name: '自营数码旗舰店' },
    });
    if (!merchant) {
      merchant = await this.merchantRepo.save(
        this.merchantRepo.create({
          tenantId: tenant.id,
          userId: merchantUser.id,
          name: '自营数码旗舰店',
          code: 'MCH0001',
          contactName: '张经理',
          contactPhone: '13900000001',
          qualifications: JSON.stringify({
            license: '91310000MA1FL0000X',
            certs: ['营业执照', '品牌授权书'],
          }),
          auditStatus: 'APPROVED',
          auditedAt: new Date(),
          auditRemark: '资料齐全，准予入驻',
          commissionRate: 500,
          status: 'ACTIVE',
        }),
      );
    }

    let pendingMerchant = await this.merchantRepo.findOne({
      where: { tenantId: tenant.id, name: '优品家居专营店' },
    });
    if (!pendingMerchant) {
      await this.merchantRepo.save(
        this.merchantRepo.create({
          tenantId: tenant.id,
          userId: merchantUser.id,
          name: '优品家居专营店',
          code: 'MCH0002',
          contactName: '李经理',
          contactPhone: '13900000002',
          qualifications: JSON.stringify({
            license: '91310000MA1FL0000Y',
            certs: ['营业执照'],
          }),
          auditStatus: 'PENDING',
          commissionRate: 800,
          status: 'ACTIVE',
        }),
      );
    }

    // ---------------------------------------------------------- 风控规则
    if ((await this.riskRuleRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      await this.riskRuleRepo.save([
        this.riskRuleRepo.create({
          tenantId: tenant.id,
          name: '单笔交易不超过 5 万元',
          type: 'AMOUNT',
          config: JSON.stringify({ maxAmount: yuanToCents(50000) }),
          action: 'REVIEW',
          weight: 60,
          status: 'ACTIVE',
        }),
        this.riskRuleRepo.create({
          tenantId: tenant.id,
          name: '单笔交易不超过 50 万元',
          type: 'LIMIT',
          config: JSON.stringify({ maxAmount: yuanToCents(500000) }),
          action: 'BLOCK',
          weight: 90,
          status: 'ACTIVE',
        }),
        this.riskRuleRepo.create({
          tenantId: tenant.id,
          name: '1 小时内下单不超过 5 笔',
          type: 'FREQUENCY',
          config: JSON.stringify({ maxCount: 5, window: 60 }),
          action: 'REVIEW',
          weight: 50,
          status: 'ACTIVE',
        }),
      ]);
    }

    if (
      (await this.blacklistRepo.count({ where: { tenantId: tenant.id } })) === 0
    ) {
      await this.blacklistRepo.save(
        this.blacklistRepo.create({
          tenantId: tenant.id,
          type: 'BLACK_PHONE',
          value: '13800000000',
          reason: '测试黑名单手机号',
          status: 'ACTIVE',
        }),
      );
    }

    // ---------------------------------------------------------- B2B 常购清单
    const buyer = await this.userRepo.findOne({
      where: { tenantId: tenant.id, username: 'buyer' },
    });
    if (buyer) {
      const listExists = await this.favoriteListRepo.findOne({
        where: { tenantId: tenant.id, userId: buyer.id },
      });
      if (!listExists) {
        const list = await this.favoriteListRepo.save(
          this.favoriteListRepo.create({
            tenantId: tenant.id,
            userId: buyer.id,
            name: '常备物料清单',
            cycleConfig: JSON.stringify({
              cycleType: 'WEEKLY',
              cycleDays: 7,
              nextAt: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
              autoOrder: false,
            }),
            status: 'ACTIVE',
          }),
        );
        const skus = await this.skuRepo.find({
          where: { tenantId: tenant.id },
          take: 3,
        });
        if (skus.length) {
          await this.favoriteItemRepo.save(
            skus.map((sku) =>
              this.favoriteItemRepo.create({
                tenantId: tenant.id,
                listId: list.id,
                skuId: sku.id,
                spuId: sku.spuId,
                productName: sku.name,
                quantity: 10,
                lastPrice: String(sku.price),
              }),
            ),
          );
        }
      }
    }

    // ---------------------------------------------------------- 询价 / 报价
    if (buyer) {
      const inquiryExists = await this.inquiryRepo.findOne({
        where: { tenantId: tenant.id, buyerId: buyer.id },
      });
      if (!inquiryExists) {
        const inquiry = await this.inquiryRepo.save(
          this.inquiryRepo.create({
            inquiryNo: generateBizNo('INQ'),
            tenantId: tenant.id,
            buyerId: buyer.id,
            title: '2026 年度办公终端集中采购',
            status: 'QUOTED',
            items: JSON.stringify([
              { skuId: 'SKU-DEMO-1', quantity: 50 },
              { skuId: 'SKU-DEMO-2', quantity: 30 },
            ]),
            quotedAmount: String(yuanToCents(268000)),
            expireAt: new Date(Date.now() + 15 * 24 * 3600_000),
            remark: '期望账期 30 天',
          }),
        );
        await this.quotationRepo.save(
          this.quotationRepo.create({
            tenantId: tenant.id,
            inquiryId: inquiry.id,
            merchantId: merchant.id,
            amount: String(yuanToCents(268000)),
            items: JSON.stringify([
              { skuId: 'SKU-DEMO-1', quantity: 50, price: yuanToCents(4200) },
              { skuId: 'SKU-DEMO-2', quantity: 30, price: yuanToCents(2600) },
            ]),
            validUntil: new Date(Date.now() + 30 * 24 * 3600_000),
            remark: '含税含运，账期 30 天',
          }),
        );
      }
    }

    // ---------------------------------------------------------- 合同 / 发票
    if (
      (await this.contractRepo.count({ where: { tenantId: tenant.id } })) === 0
    ) {
      await this.contractRepo.save([
        this.contractRepo.create({
          contractNo: generateBizNo('CT'),
          tenantId: tenant.id,
          userId: buyer?.id ?? merchantUser.id,
          title: '年度框架采购协议',
          amount: String(yuanToCents(1000000)),
          startAt: new Date(),
          endAt: new Date(Date.now() + 365 * 24 * 3600_000),
          status: 'SIGNED',
          content: '甲方平台，乙方自营数码旗舰店，就终端设备集中采购达成框架协议。',
          signedAt: new Date(),
        }),
      ]);
    }

    if ((await this.invoiceRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      await this.invoiceRepo.save([
        this.invoiceRepo.create({
          invoiceNo: generateBizNo('INV'),
          tenantId: tenant.id,
          userId: buyer?.id ?? merchantUser.id,
          type: 'VAT_NORMAL',
          title: '某某科技有限公司',
          taxNo: '91310000MA1FL0000X',
          amount: String(yuanToCents(268000)),
          taxAmount: String(yuanToCents(15485)),
          status: 'ISSUED',
          email: 'finance@example.com',
          issuedAt: new Date(),
        }),
      ]);
    }

    // ---------------------------------------------------------- 对账 / 结算
    if ((await this.reconRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      const periodStart = new Date(Date.now() - 30 * 24 * 3600_000);
      const periodEnd = new Date();
      await this.reconRepo.save(
        this.reconRepo.create({
          reconNo: generateBizNo('REC'),
          tenantId: tenant.id,
          periodStart,
          periodEnd,
          orderCount: 0,
          paymentCount: 0,
          refundCount: 0,
          orderAmount: '0',
          paymentAmount: '0',
          refundAmount: '0',
          diffAmount: '0',
          status: 'BALANCED',
          diffDetail: JSON.stringify({ items: [] }),
          checkedAt: new Date(),
        }),
      );
    }

    if ((await this.settlementRepo.count({ where: { tenantId: tenant.id } })) === 0) {
      const periodStart = new Date(Date.now() - 30 * 24 * 3600_000);
      const periodEnd = new Date();
      await this.settlementRepo.save(
        this.settlementRepo.create({
          settlementNo: generateBizNo('STL'),
          tenantId: tenant.id,
          merchantId: merchant.id,
          periodStart,
          periodEnd,
          orderAmount: String(yuanToCents(268000)),
          refundAmount: '0',
          commissionAmount: String(yuanToCents(13400)),
          settleAmount: String(yuanToCents(254600)),
          status: 'PENDING',
          detail: JSON.stringify({ orderCount: 12, note: '上月结算周期' }),
        }),
      );
    }

    // ---------------------------------------------------------- AI 知识库
    if (
      (await this.knowledgeRepo.count({ where: { tenantId: tenant.id } })) === 0
    ) {
      await this.knowledgeRepo.save([
        this.knowledgeRepo.create({
          tenantId: tenant.id,
          title: '售后退换货规则',
          type: 'FAQ',
          content:
            '1. 签收 7 天内无理由退换货；\n2. 换货需商品完好且不影响二次销售；\n3. 退款原路退回，1-3 个工作日到账；\n4. 大件商品需承担往返运费。',
          chunks: JSON.stringify([
            '签收 7 天内无理由退换货。',
            '换货需商品完好且不影响二次销售。',
            '退款原路退回，1-3 个工作日到账。',
          ]),
          status: 'PARSED',
          chunkCount: 3,
        }),
        this.knowledgeRepo.create({
          tenantId: tenant.id,
          title: '企业采购账期说明',
          type: 'DOC',
          content:
            '企业客户经平台授信审核通过后，可使用授信支付或账期结算。授信额度默认 50 万元，账期最长 60 天。逾期将影响后续授信审批。',
          chunks: JSON.stringify([
            '企业客户经平台授信审核通过后，可使用授信支付或账期结算。',
            '授信额度默认 50 万元，账期最长 60 天。',
          ]),
          status: 'PARSED',
          chunkCount: 2,
        }),
      ]);
    }
  }

  private async ensureRole(
    tenantId: string,
    code: string,
    name: string,
    dataScope: string,
  ): Promise<Role> {
    let role = await this.roleRepo.findOne({ where: { tenantId, code } });
    if (!role) {
      role = await this.roleRepo.save(
        this.roleRepo.create({
          tenantId,
          code,
          name,
          dataScope,
          builtin: true,
          status: 'ACTIVE',
        }),
      );
    }
    return role;
  }

  private async bindPermissions(
    roleId: string,
    tenantId: string,
    permMap: Map<string, Permission>,
    codes: string[],
  ): Promise<void> {
    const existing = await this.rolePermissionRepo.find({
      where: { roleId },
    });
    const existingCodes = new Set(existing.map((e) => e.permissionCode));
    const target = codes.length
      ? codes
      : Array.from(permMap.keys());

    const toAdd = target.filter((c) => !existingCodes.has(c));
    if (toAdd.length) {
      await this.rolePermissionRepo.save(
        toAdd.map((code) =>
          this.rolePermissionRepo.create({
            tenantId,
            roleId,
            permissionCode: code,
          }),
        ),
      );
    }
  }

  private async ensureUser(
    tenantId: string,
    orgId: string,
    params: {
      username: string;
      nickname: string;
      password: string;
      roleIds: string[];
      userType: string;
      memberLevel?: number;
    },
  ): Promise<User> {
    let user = await this.userRepo.findOne({
      where: { tenantId, username: params.username },
    });
    if (!user) {
      user = await this.userRepo.save(
        this.userRepo.create({
          tenantId,
          username: params.username,
          nickname: params.nickname,
          password: hashPassword(params.password),
          orgId,
          roleIds: JSON.stringify(params.roleIds),
          userType: params.userType,
          status: UserStatus.ACTIVE,
          creditLimit: String(yuanToCents(500000)),
          creditUsed: '0',
          balance: String(yuanToCents(100000)),
          memberLevel: params.memberLevel ?? 0,
        }),
      );
      this.logger.log(`创建用户: ${params.username} / ${params.password}`);
    }
    return user;
  }
}
