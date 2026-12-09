import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/public.decorator';
import { AuthUser } from '../../common/guards/jwt-auth.guard';
import { UserContentService } from './user-content.service';

export class AddFavoriteDto {
  spuId: string;
  skuId?: string;
  groupName?: string;
  notifyPriceDrop?: boolean;
}

export class RecordBrowsingDto {
  spuId: string;
  source?: string;
}

@Controller('favorites')
export class FavoriteController {
  constructor(private readonly userContentService: UserContentService) {}

  /** 添加收藏 */
  @Post()
  async add(@Body() dto: AddFavoriteDto, @CurrentUser() user: AuthUser) {
    return this.userContentService.addFavorite({
      ...dto,
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }

  /** 取消收藏 */
  @Delete(':spuId')
  async remove(
    @Param('spuId') spuId: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.userContentService.removeFavorite(user.userId, spuId);
    return { success: true };
  }

  /** 收藏列表 */
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('groupName') groupName?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.userContentService.listFavorites({
      tenantId: user.tenantId,
      userId: user.userId,
      groupName,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 收藏分组 */
  @Get('groups')
  async groups(@CurrentUser() user: AuthUser) {
    return this.userContentService.listFavoriteGroups({
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }
}

@Controller('browsing-history')
export class BrowsingHistoryController {
  constructor(private readonly userContentService: UserContentService) {}

  /** 记录浏览足迹 */
  @Post()
  async record(
    @Body() dto: RecordBrowsingDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.userContentService.recordBrowsing({
      ...dto,
      tenantId: user.tenantId,
      userId: user.userId,
    });
    return { success: true };
  }

  /** 最近浏览 */
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.userContentService.listBrowsingHistory({
      tenantId: user.tenantId,
      userId: user.userId,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 20,
    });
  }

  /** 清空足迹 */
  @Delete()
  async clear(@CurrentUser() user: AuthUser) {
    await this.userContentService.clearBrowsingHistory(
      user.tenantId,
      user.userId,
    );
    return { success: true };
  }
}

@Controller('recommendations')
export class RecommendationController {
  constructor(private readonly userContentService: UserContentService) {}

  /** 猜你喜欢 */
  @Get()
  async guess(
    @CurrentUser() user: AuthUser,
    @Query('limit') limit?: number,
  ) {
    return this.userContentService.guessYouLike({
      tenantId: user.tenantId,
      userId: user.userId,
      limit: Number(limit) || 10,
    });
  }

  /** 相关推荐 */
  @Get('related/:spuId')
  async related(
    @Param('spuId') spuId: string,
    @CurrentUser() user: AuthUser,
    @Query('limit') limit?: number,
  ) {
    return this.userContentService.recommend({
      tenantId: user.tenantId,
      userId: user.userId,
      spuId,
      limit: Number(limit) || 10,
    });
  }
}
