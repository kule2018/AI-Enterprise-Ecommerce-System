<template>
  <div
    style="
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%);
    "
  >
    <el-card style="width: 420px; border-radius: 12px">
      <div style="text-align: center; margin-bottom: 22px">
        <div style="font-size: 21px; font-weight: 700; color: #2563eb">
          AI 企业级电商交易系统
        </div>
        <div style="font-size: 13px; color: #9ca3af; margin-top: 6px">
          企业级多模式电商交易平台
        </div>
      </div>

      <el-form ref="formRef" :model="form" :rules="rules" size="large">
        <el-form-item prop="tenantCode">
          <el-select
            v-model="form.tenantCode"
            placeholder="选择租户"
            style="width: 100%"
          >
            <el-option
              v-for="t in tenants"
              :key="t.code"
              :label="t.name"
              :value="t.code"
            >
              <span>{{ t.name }}</span>
              <span
                style="float: right; color: #9ca3af; font-size: 12px"
              >{{ t.businessModel }}</span>
            </el-option>
          </el-select>
        </el-form-item>

        <el-form-item prop="username">
          <el-input
            v-model="form.username"
            placeholder="用户名"
            :prefix-icon="User"
          />
        </el-form-item>

        <el-form-item prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="密码"
            show-password
            :prefix-icon="Lock"
            @keyup.enter="onSubmit"
          />
        </el-form-item>

        <el-button
          type="primary"
          style="width: 100%"
          :loading="userStore.loading"
          @click="onSubmit"
        >
          登 录
        </el-button>
      </el-form>

      <el-divider>演示账号</el-divider>
      <div style="font-size: 12px; color: #6b7280; line-height: 2">
        <div>平台管理员：admin / Admin@123</div>
        <div>运营专员：operator / Oper@123</div>
        <div>企业采购：buyer / Buyer@123</div>
        <div>消费者：consumer / User@123</div>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { User, Lock } from '@element-plus/icons-vue';
import { authApi } from '@/api';
import { useUserStore } from '@/stores/user';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();

const formRef = ref<FormInstance>();
const tenants = ref<any[]>([]);
const form = ref({
  tenantCode: 'default',
  username: 'admin',
  password: 'Admin@123',
});

const rules: FormRules = {
  tenantCode: [{ required: true, message: '请选择租户', trigger: 'change' }],
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

onMounted(async () => {
  try {
    const data = await authApi.tenants();
    tenants.value = data ?? [];
  } catch {
    /* 租户列表加载失败时使用默认值 */
  }
});

const onSubmit = async () => {
  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid) return;
  try {
    await userStore.login(
      form.value.tenantCode,
      form.value.username,
      form.value.password,
    );
    ElMessage.success('登录成功');
    const redirect = (route.query.redirect as string) || '/';
    router.push(redirect);
  } catch (e) {
    /* 错误已由拦截器提示 */
  }
};
</script>
