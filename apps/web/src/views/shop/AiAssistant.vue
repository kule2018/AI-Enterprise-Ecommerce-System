<template>
  <div class="ai-chat">
    <div class="ai-messages" ref="messagesEl">
      <div v-for="(m, i) in messages" :key="i" class="ai-message" :class="m.role">
        <div class="ai-avatar">{{ m.role === 'user' ? '我' : 'AI' }}</div>
        <div style="flex: 1; min-width: 0">
          <div class="ai-bubble">{{ m.content }}</div>

          <div v-for="(t, ti) in m.tools ?? []" :key="ti" class="ai-tool-call">
            <el-icon><Tools /></el-icon>
            调用工具 {{ t.name }}
            <span v-if="t.result"> · {{ t.result }}</span>
          </div>

          <div
            v-for="p in m.proposals ?? []"
            :key="p.id"
            class="ai-proposal"
          >
            <div style="font-weight: 600; font-size: 13px">
              <el-icon><Warning /></el-icon>
              待确认操作
            </div>
            <div style="font-size: 13px; margin: 8px 0">{{ p.summary }}</div>
            <div
              style="
                font-size: 11px;
                color: #92400e;
                display: flex;
                gap: 10px;
                margin-bottom: 8px;
              "
            >
              <span>类型：{{ p.type }}</span>
              <span>风险：{{ p.riskLevel }}</span>
              <span>编号：{{ p.proposalNo }}</span>
            </div>
            <el-button
              type="primary"
              size="small"
              :loading="processingId === p.id"
              @click="confirmProposal(p)"
            >
              确认执行
            </el-button>
            <el-button size="small" @click="rejectProposal(p)">拒绝</el-button>
          </div>
        </div>
      </div>

      <div v-if="streaming" class="ai-message">
        <div class="ai-avatar">AI</div>
        <div class="ai-bubble">
          <span v-for="(c, ci) in streamBuffer" :key="ci">{{ c }}</span>
          <el-icon class="is-loading"><Loading /></el-icon>
        </div>
      </div>
    </div>

    <div class="ai-input">
      <el-input
        v-model="input"
        type="textarea"
        :rows="2"
        resize="none"
        placeholder="描述你的需求，例如：帮我找一款 5000 元以内的手机，或把我购物车里的商品下单"
        @keydown.enter.exact.prevent="send"
      />
      <el-button type="primary" :loading="sending" @click="send">
        发送
      </el-button>
    </div>

    <div style="padding: 8px 18px; border-top: 1px solid #e5e7eb; background: #fafafa">
      <el-space wrap size="small">
        <el-button size="small" @click="quick('帮我找一款手机')">找手机</el-button>
        <el-button size="small" @click="quick('查一下我的订单')">我的订单</el-button>
        <el-button size="small" @click="quick('查询优惠券')">我的优惠券</el-button>
        <el-button size="small" @click="quick('把购物车加满')">一键加购</el-button>
      </el-space>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { agentChat, aiApi } from '@/api';
import { useUserStore } from '@/stores/user';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  tools?: Array<{ name: string; result?: string }>;
  proposals?: any[];
}

const userStore = useUserStore();
const messages = ref<ChatMsg[]>([]);
const input = ref('');
const sending = ref(false);
const streaming = ref(false);
const streamBuffer = ref<string[]>([]);
const messagesEl = ref<HTMLElement>();
const sessionId = ref(`sess_${Date.now().toString(36)}`);
const processingId = ref('');

const scrollToBottom = async () => {
  await nextTick();
  if (messagesEl.value) {
    messagesEl.value.scrollTop = messagesEl.value.scrollHeight;
  }
};

onMounted(() => {
  messages.value.push({
    role: 'assistant',
    content:
      '您好，我是智能导购助手。您可以直接说需求，例如「帮我找一款 5000 元以内的手机」，' +
      '或者「把购物车里的商品下单」。涉及加购、下单、退款等操作时，我会先给您一个提案，您确认后才会执行。',
  });
});

const quick = (text: string) => {
  input.value = text;
  send();
};

const send = async () => {
  const text = input.value.trim();
  if (!text || sending.value) return;

  messages.value.push({ role: 'user', content: text });
  input.value = '';
  sending.value = true;
  streaming.value = true;
  streamBuffer.value = [];
  await scrollToBottom();

  const assistantMsg: ChatMsg = { role: 'assistant', content: '' };
  messages.value.push(assistantMsg);
  await scrollToBottom();

  try {
    await agentChat(text, sessionId.value, async (type, data) => {
      if (type === 'tool_call') {
        assistantMsg.tools = assistantMsg.tools ?? [];
        assistantMsg.tools.push({ name: data.name });
        await scrollToBottom();
      } else if (type === 'tool_result') {
        const last = assistantMsg.tools?.[assistantMsg.tools.length - 1];
        if (last) {
          last.result = data.ok
            ? data.data?.proposal
              ? '已生成提案'
              : '执行成功'
            : data.error;
        }
        await scrollToBottom();
      } else if (type === 'proposal') {
        assistantMsg.proposals = assistantMsg.proposals ?? [];
        assistantMsg.proposals.push(data);
        await scrollToBottom();
      } else if (type === 'token') {
        streamBuffer.value.push(data.content);
        await scrollToBottom();
      } else if (type === 'final') {
        assistantMsg.content = data.finalMessage ?? assistantMsg.content;
      }
    });
  } catch (e) {
    assistantMsg.content = '抱歉，AI 服务暂时不可用，请稍后再试。';
  } finally {
    streaming.value = false;
    if (!assistantMsg.content && !assistantMsg.proposals?.length) {
      assistantMsg.content = streamBuffer.value.join('');
    }
    await scrollToBottom();
  }
};

const confirmProposal = async (proposal: any) => {
  processingId.value = proposal.id;
  try {
    const result = await aiApi.confirm(proposal.id, proposal.oneTimeTicket);
    ElMessage.success('已执行');
    const target = messages.value.find((m) =>
      m.proposals?.some((p) => p.id === proposal.id),
    );
    if (target) {
      target.content +=
        `\n\n✅ 已确认执行：${result.result?.orderNo ?? result.result?.addedCount ?? ''}`;
    }
  } catch (e) {
    /* 错误已提示 */
  } finally {
    processingId.value = '';
    await scrollToBottom();
  }
};

const rejectProposal = async (proposal: any) => {
  await aiApi.reject(proposal.id, '用户拒绝');
  const target = messages.value.find((m) =>
    m.proposals?.some((p) => p.id === proposal.id),
  );
  if (target) {
    target.content += '\n\n已拒绝该操作。';
  }
  await scrollToBottom();
};
</script>
