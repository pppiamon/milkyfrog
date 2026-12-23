<template>
<main class="mf-login">
<section>
  <h1>奶蛙创作管理系统</h1>
  <el-form
  ref="formRef"
  :model="baseForm"
  :rules="formRules"
  label-position="top"
  size="large"
  @submit.prevent
        >
  <el-form-item
    label="账号"
    prop="username"
    ><el-input
      v-model="baseForm.username"
      placeholder="请输入账号"
      autocomplete="username"
  /></el-form-item>
  <el-form-item
    label="密码"
    prop="password"
    ><el-input
      v-model="baseForm.password"
      type="password"
      show-password
      placeholder="请输入密码"
      autocomplete="current-password"
  /></el-form-item>
  <el-form-item
    label="验证码"
    prop="captchaValue"
    ><el-input
      v-model="baseForm.captchaValue"
      class="mf-login-captcha"
      placeholder="请输入图形验证码"
      autocomplete="off"
      ><template #append
        ><Captcha
          ref="codeRef"
          v-model="baseForm.uuid"
          title="点击刷新验证码" /></template></el-input
  ></el-form-item>
  <el-alert
    v-if="loginError"
    class="mf-login-error"
    :title="loginError"
    type="error"
    :closable="false"
    show-icon
  />
  <el-button
    class="mf-login-submit"
    type="primary"
    :loading="loading"
    @click="submit(false)"
    >登录</el-button
  >
  <el-button
    v-if="ldap"
    class="mf-login-submit mf-login-ldap"
    :loading="loading"
    @click="submit(true)"
    >目录账号登录</el-button
  >
        </el-form>
</section>
</main>
</template>

<script setup>
import { computed, ref, unref } from "vue";
import { defineRouteMeta, useLogin, Captcha } from "@kesplus/kesplus";

defineOptions({ name: "MilkyFrogLogin" });
const formRef = ref();
const codeRef = ref();
const { baseForm, formRules, loading, doLogin, ldap, error } = useLogin(
  formRef,
  codeRef
);
const loginError = computed(() => {
  const value = unref(error);
  return value ? value.message || String(value) : "";
});
async function submit(isLdap) {
  if (loading.value) return;
  try {
    await doLogin(isLdap);
  } catch {
    /* 字段校验结果由表单展示，认证结果由 KES 登录组件展示。 */
  }
}
</script>
<script>
defineRouteMeta({
  name: "login",
  title: "登录",
  isHide: true,
  layout: { navigation: null },
});
</script>

<style scoped>
.mf-login{display:grid;place-items:center;min-height:100vh;background:#edf4ef;padding:28px;}
.mf-login section{width:min(390px,100%);padding:32px;background:white;border-radius:20px;box-shadow:0 15px 64px #123a2012;}
h1{font-size:24px;color:#214836;margin:0 0 25px;}
.mf-login-submit{width:100%;margin:10px 0 0;}
.mf-login-captcha :deep(.el-input-group__append){padding:0;cursor:pointer;}
.mf-login-captcha :deep(img){max-height:32px;}
</style>
