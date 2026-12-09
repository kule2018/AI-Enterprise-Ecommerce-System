import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  User,
  Role,
  Permission,
  RolePermission,
  Org,
  Tenant,
  ApiKey,
  Favorite,
  BrowsingHistory,
} from '../../database/entities';
import { DatabaseModule } from '../../database/database.module';
import { ApiKeyAuthService } from '../../common/guards/api-key-auth.service';
import { UserService } from './user.service';
import { AuthService } from './auth.service';
import { DataScopeService } from './data-scope.service';
import {
  AuthController,
  UserController,
  RoleController,
  PermissionController,
  OrgController,
  TenantController,
  ApiKeyController,
} from './user.controller';

@Module({
  imports: [
    DatabaseModule,
    TypeOrmModule.forFeature([
      User,
      Role,
      Permission,
      RolePermission,
      Org,
      Tenant,
      ApiKey,
      Favorite,
      BrowsingHistory,
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwt.secret'),
        signOptions: {
          expiresIn: config.get<string>('jwt.accessExpiresIn') as any,
        },
      }),
    }),
  ],
  controllers: [
    AuthController,
    UserController,
    RoleController,
    PermissionController,
    OrgController,
    TenantController,
    ApiKeyController,
  ],
  providers: [UserService, AuthService, DataScopeService, ApiKeyAuthService],
  exports: [
    UserService,
    AuthService,
    DataScopeService,
    ApiKeyAuthService,
  ],
})
export class UserModule {}
