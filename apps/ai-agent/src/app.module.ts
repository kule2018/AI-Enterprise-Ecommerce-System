import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ToolRegistry } from './tools/tool-registry';
import { GatewayClient } from './tools/gateway-client.service';
import { EcommerceTools } from './tools/ecommerce-tools';
import { McpServerController } from './mcp/mcp-server';
import { LlmProvider } from './llm/llm.provider';
import { StateGraphOrchestrator } from './graph/state-graph';
import { AgentController } from './agent/agent.controller';
import { PromptTemplateService } from './prompt/prompt-template.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      load: [
        () => ({
          ai: {
            gatewayBaseUrl:
              process.env.AI_GATEWAY_BASE_URL ?? 'http://127.0.0.1:3000/api',
            internalToken: process.env.AI_INTERNAL_TOKEN ?? 'dev-internal-agent-token',
            provider: process.env.AI_PROVIDER ?? 'mock',
            providerBaseUrl: process.env.AI_PROVIDER_BASE_URL ?? '',
            providerApiKey: process.env.AI_PROVIDER_API_KEY ?? '',
            providerModel: process.env.AI_PROVIDER_MODEL ?? 'gpt-4o-mini',
            maxSteps: Number(process.env.AI_MAX_STEPS ?? 12),
          },
        }),
      ],
    }),
  ],
  controllers: [McpServerController, AgentController],
  providers: [
    ToolRegistry,
    GatewayClient,
    EcommerceTools,
    LlmProvider,
    PromptTemplateService,
    StateGraphOrchestrator,
  ],
})
export class AppModule {}
