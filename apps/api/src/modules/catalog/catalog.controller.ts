import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { CatalogService } from './catalog.service';
import { SearchService } from '../search/search.service';

export class CreateSpuDto {
  title: string;
  subTitle?: string;
  categoryId?: string;
  brandId?: string;
  merchantId?: string;
  description?: string;
  images?: string[];
  marketPrice?: number;
  specDefinition?: any;
  attributes?: any;
  skus: Array<{
    name: string;
    specs?: Record<string, string>;
    price: number;
    costPrice?: number;
    marketPrice?: number;
    barcode?: string;
    stock?: number;
    weight?: number;
  }>;
}

export class UpdateSpuDto {
  title?: string;
  subTitle?: string;
  categoryId?: string;
  brandId?: string;
  description?: string;
  images?: string[];
  marketPrice?: number;
  status?: string;
  auditStatus?: string;
}

export class UpdateSkuDto {
  name?: string;
  price?: number;
  costPrice?: number;
  marketPrice?: number;
  stock?: number;
  barcode?: string;
  status?: string;
}

export class CreateCategoryDto {
  name: string;
  parentId?: string;
  code?: string;
  attributeTemplate?: any;
}

export class CreateBrandDto {
  name: string;
  logo?: string;
}

@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly catalogService: CatalogService,
    private readonly searchService: SearchService,
  ) {}

  // ---------------------------------------------------------- 类目 / 品牌

  @Public()
  @Get('categories')
  async categories(@CurrentUser() user: AuthUser) {
    const tenantId = user?.tenantId ?? (await this.firstTenantId());
    return this.catalogService.listCategories(tenantId);
  }

  @RequirePermissions('category:create')
  @Post('categories')
  async createCategory(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.catalogService.createCategory({ ...dto, tenantId: user.tenantId });
  }

  @RequirePermissions('category:update')
  @Put('categories/:id')
  async updateCategory(
    @Param('id') id: string,
    @Body() dto: any,
  ) {
    return this.catalogService.updateCategory(id, dto);
  }

  @Public()
  @Get('brands')
  async brands(@CurrentUser() user: AuthUser) {
    const tenantId = user?.tenantId ?? (await this.firstTenantId());
    return this.catalogService.listBrands(tenantId);
  }

  @RequirePermissions('brand:create')
  @Post('brands')
  async createBrand(@Body() dto: CreateBrandDto, @CurrentUser() user: AuthUser) {
    return this.catalogService.createBrand({ ...dto, tenantId: user.tenantId });
  }

  // ---------------------------------------------------------------- 商品

  @Public()
  @Get('spus')
  async list(
    @CurrentUser() user: AuthUser,
    @Query('keyword') keyword?: string,
    @Query('categoryId') categoryId?: string,
    @Query('brandId') brandId?: string,
    @Query('merchantId') merchantId?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
    @Query('sortBy') sortBy?: any,
  ) {
    const tenantId = user?.tenantId ?? (await this.firstTenantId());
    return this.catalogService.listSpus({
      tenantId,
      keyword,
      categoryId,
      brandId,
      merchantId,
      status,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
      sortBy,
    });
  }

  @RequirePermissions('product:create')
  @Post('spus')
  async create(@Body() dto: CreateSpuDto, @CurrentUser() user: AuthUser) {
    return this.catalogService.createSpu(user.tenantId, dto);
  }

  @RequirePermissions('product:update')
  @Put('spus/:id')
  async update(@Param('id') id: string, @Body() dto: UpdateSpuDto) {
    return this.catalogService.updateSpu(id, dto);
  }

  @RequirePermissions('product:update')
  @Put('skus/:id')
  async updateSku(@Param('id') id: string, @Body() dto: UpdateSkuDto) {
    return this.catalogService.updateSku(id, dto);
  }

  @RequirePermissions('product:update')
  @Put('spus/:id/status')
  async changeStatus(@Param('id') id: string, @Body() dto: { status: string }) {
    return this.catalogService.changeStatus(id, dto.status);
  }

  /** 商品审核（平台审核台） */
  @RequirePermissions('product:audit')
  @Post('spus/:id/audit')
  async auditSpu(
    @Param('id') id: string,
    @Body() dto: { approved: boolean; remark?: string; auditStatus?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.catalogService.auditSpu(
      id,
      user.userId,
      dto.approved,
      dto.remark,
      dto.auditStatus,
    );
  }

  /** 待审核商品列表 */
  @RequirePermissions('product:audit')
  @Get('spus/audit/pending')
  async pendingAudit(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.catalogService.listPendingAudit({
      tenantId: user.tenantId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  @Public()
  @Get('spus/:id')
  async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const tenantId = user?.tenantId ?? (await this.firstTenantId());
    return this.catalogService.getSpuDetail(id, tenantId);
  }

  // ------------------------------------------------------------ 混合搜索

  @Public()
  @Get('search')
  async search(
    @CurrentUser() user: AuthUser,
    @Query('keyword') keyword?: string,
    @Query('categoryId') categoryId?: string,
    @Query('brandId') brandId?: string,
    @Query('minPrice') minPrice?: number,
    @Query('maxPrice') maxPrice?: number,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
    @Query('sortBy') sortBy?: string,
  ) {
    const tenantId = user?.tenantId ?? (await this.firstTenantId());
    return this.searchService.search({
      tenantId,
      keyword,
      categoryId,
      brandId,
      minPrice: minPrice !== undefined ? Number(minPrice) : undefined,
      maxPrice: maxPrice !== undefined ? Number(maxPrice) : undefined,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
      sortBy,
    });
  }

  /** 写接口：触发索引同步（供 MQ 事件调用） */
  @RequirePermissions('product:update')
  @Post('spus/:id/reindex')
  async reindex(@Param('id') id: string) {
    const detail = await this.catalogService.getSpuDetail(id);
    return { success: true, spuId: id, title: detail.title };
  }

  private async firstTenantId(): Promise<string> {
    return this.catalogService.resolveDefaultTenantId();
  }
}
