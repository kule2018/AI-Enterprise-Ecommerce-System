import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { B2BPurchaseService } from './b2b-purchase.service';

export class CreateListDto {
  name: string;
  cycleConfig?: any;
}

export class AddToListDto {
  skuId: string;
  quantity: number;
}

export class BatchImportDto {
  /** 二选一：结构化行 或 文本（每行：编码,数量） */
  rows?: Array<{ materialCode: string; quantity: number }>;
  text?: string;
}

export class CycleConfigDto {
  cycle: string;
  interval?: number;
  startDate?: string;
  autoOrder?: boolean;
}

export class CreateInquiryDto {
  title: string;
  items: Array<{ skuId: string; quantity: number; name?: string }>;
  remark?: string;
  expireDays?: number;
}

export class QuoteDto {
  inquiryId: string;
  merchantId: string;
  items: Array<{ skuId: string; name: string; quantity: number; unitPrice: number }>;
  validDays?: number;
  remark?: string;
}

export class ApplyInvoiceDto {
  type: string;
  title: string;
  taxNo?: string;
  amount: number;
  email?: string;
  orderIds?: string[];
}

export class CreateContractDto {
  title: string;
  amount: number;
  startAt?: string;
  endAt?: string;
  content?: string;
}

export class AdjustCreditDto {
  userId: string;
  /** 授信额度（元） */
  creditLimit: number;
  remark?: string;
}

export class InvoiceProfileDto {
  id?: string;
  title: string;
  taxNo?: string;
  address?: string;
  phone?: string;
  bankName?: string;
  bankAccount?: string;
  type?: string;
  isDefault?: boolean;
}

@Controller('b2b')
export class B2BPurchaseController {
  constructor(private readonly purchaseService: B2BPurchaseService) {}

  // ------------------------------------------------------- 常购清单

  @Get('lists')
  async lists(@CurrentUser() user: AuthUser) {
    return this.purchaseService.listLists(user.userId);
  }

  @Post('lists')
  async createList(@Body() dto: CreateListDto, @CurrentUser() user: AuthUser) {
    return this.purchaseService.createList({
      tenantId: user.tenantId,
      userId: user.userId,
      name: dto.name,
      cycleConfig: dto.cycleConfig,
    });
  }

  @Post('lists/:listId/items')
  async addToList(
    @Param('listId') listId: string,
    @Body() dto: AddToListDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.addToList({
      tenantId: user.tenantId,
      listId,
      skuId: dto.skuId,
      quantity: dto.quantity,
    });
  }

  @Delete('lists/:listId/items/:itemId')
  async removeItem(
    @Param('listId') listId: string,
    @Param('itemId') itemId: string,
  ) {
    await this.purchaseService.removeListItem(listId, itemId);
    return { success: true };
  }

  @Post('lists/:listId/repurchase')
  async repurchase(
    @Param('listId') listId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.repurchase(listId, user.userId);
  }

  // ------------------------------------------------------- 周期性采购

  /** 配置周期性采购 */
  @Put('lists/:listId/cycle')
  async configureCycle(
    @Param('listId') listId: string,
    @Body() dto: CycleConfigDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.configureCycle({
      tenantId: user.tenantId,
      listId,
      userId: user.userId,
      cycleConfig: dto,
    });
  }

  /** 立即执行一次周期采购 */
  @Post('lists/:listId/cycle/run')
  async triggerCycle(
    @Param('listId') listId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.triggerCycle(listId, user.userId);
  }

  // ------------------------------------------------------ 批量导入

  @Post('batch-import')
  async batchImport(
    @Body() dto: BatchImportDto,
    @CurrentUser() user: AuthUser,
  ) {
    const rows =
      dto.rows ?? this.purchaseService.parseBatchText(dto.text ?? '');
    return this.purchaseService.batchImport({
      tenantId: user.tenantId,
      userId: user.userId,
      rows,
    });
  }

  @Post('batch-import/parse')
  parse(@Body() dto: { text: string }) {
    return this.purchaseService.parseBatchText(dto.text);
  }

  /** Excel 批量导入：上传 .xlsx/.xls 文件 */
  @Post('batch-import/excel')
  @UseInterceptors(FileInterceptor('file'))
  async importExcel(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file?.buffer) {
      throw new BadRequestException('请上传 Excel 文件');
    }
    const rows = this.purchaseService.parseExcel(file.buffer);
    return this.purchaseService.batchImport({
      tenantId: user.tenantId,
      userId: user.userId,
      rows,
    });
  }

  // ---------------------------------------------------------- 询报价

  @Get('inquiries')
  async inquiries(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.purchaseService.listInquiries({
      tenantId: user.tenantId,
      buyerId: user.userId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @Post('inquiries')
  async createInquiry(
    @Body() dto: CreateInquiryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.createInquiry({
      tenantId: user.tenantId,
      buyerId: user.userId,
      ...dto,
    });
  }

  @RequirePermissions('b2b:quote')
  @Post('quotations')
  async quote(@Body() dto: QuoteDto, @CurrentUser() user: AuthUser) {
    return this.purchaseService.quote({
      tenantId: user.tenantId,
      ...dto,
    });
  }

  @Get('inquiries/:id/compare')
  async compare(@Param('id') id: string) {
    return this.purchaseService.compareQuotations(id);
  }

  /** 选中报价转订单（询价 → 报价 → 比价 → 转订单） */
  @Post('quotations/:id/convert')
  async convert(
    @Param('id') id: string,
    @Body() dto: { addressId?: string; remark?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.convertQuotationToOrder({
      tenantId: user.tenantId,
      buyerId: user.userId,
      quotationId: id,
      addressId: dto.addressId,
      remark: dto.remark,
    });
  }

  // ------------------------------------------------------------ 发票

  @Get('invoices')
  async invoices(@CurrentUser() user: AuthUser) {
    return this.purchaseService.listInvoices({
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }

  @Post('invoices')
  async applyInvoice(
    @Body() dto: ApplyInvoiceDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.applyInvoice({
      tenantId: user.tenantId,
      userId: user.userId,
      ...dto,
    });
  }

  @RequirePermissions('invoice:issue')
  @Post('invoices/:id/issue')
  async issueInvoice(@Param('id') id: string) {
    return this.purchaseService.issueInvoice(id);
  }

  // ------------------------------------------------------------ 合同

  @Get('contracts')
  async contracts(@CurrentUser() user: AuthUser) {
    return this.purchaseService.listContracts({
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }

  @Post('contracts')
  async createContract(
    @Body() dto: CreateContractDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.createContract({
      tenantId: user.tenantId,
      userId: user.userId,
      title: dto.title,
      amount: Math.round(dto.amount * 100),
      startAt: dto.startAt ? new Date(dto.startAt) : undefined,
      endAt: dto.endAt ? new Date(dto.endAt) : undefined,
      content: dto.content,
    });
  }

  @Post('contracts/:id/sign')
  async signContract(@Param('id') id: string) {
    return this.purchaseService.signContract(id);
  }

  // ------------------------------------------------------ 授信额度

  /** 授信额度概览（本人） */
  @Get('credit/quota')
  async creditQuota(@CurrentUser() user: AuthUser) {
    return this.purchaseService.getCreditQuota({
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }

  /** 调整授信额度（平台运营） */
  @RequirePermissions('b2b:credit')
  @Post('credit/adjust')
  async adjustCredit(@Body() dto: AdjustCreditDto, @CurrentUser() user: AuthUser) {
    return this.purchaseService.adjustCreditQuota({
      tenantId: user.tenantId,
      userId: dto.userId,
      creditLimit: Math.round(Number(dto.creditLimit) * 100),
      operatorId: user.userId,
      remark: dto.remark,
    });
  }

  // ------------------------------------------------------ 开票信息

  @Get('invoice-profiles')
  async invoiceProfiles(@CurrentUser() user: AuthUser) {
    return this.purchaseService.listInvoiceProfiles({
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }

  @Post('invoice-profiles')
  async saveInvoiceProfile(
    @Body() dto: InvoiceProfileDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchaseService.saveInvoiceProfile({
      tenantId: user.tenantId,
      userId: user.userId,
      ...dto,
    });
  }

  @Delete('invoice-profiles/:id')
  async removeInvoiceProfile(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.purchaseService.removeInvoiceProfile(id, user.userId);
    return { success: true };
  }
}
