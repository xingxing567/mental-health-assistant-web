<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { apiUrl } from '../api/client';
import { ArrowRight, Camera, Info, Lock, Shield, Sparkles, UserRound } from 'lucide-vue-next';

const props = defineProps({
  profile: { type: Object, default: null },
  avatarUploading: { type: Boolean, default: false },
  /** 助手形象：{ name, avatarUrl, saving }，受控数据由 App 持有 */
  assistantSettings: { type: Object, default: () => ({ name: '心岛', avatarUrl: '', saving: false }) },
});

const emit = defineEmits([
  'save-profile',
  'upload-avatar',
  'save-assistant',
  'upload-assistant-avatar',
  'clear-assistant-avatar',
  'go-settings',
]);

const profileForm = reactive({ nickname: '', gender: '', age: null });
const avatarInput = ref(null);
const assistantForm = reactive({ name: '' });
const assistantAvatarInput = ref(null);
const assistantAvatarFailed = ref(false);
/** 用户头像坏链兜底：加载失败回到昵称首字圆 */
const profileAvatarFailed = ref(false);

const roleLabel = computed(() => (props.profile?.role === 'ADMIN' ? '管理员' : '成员'));
const genderText = computed(() => props.profile?.gender || '未填写');
const ageText = computed(() => (props.profile?.age ?? null) !== null ? `${props.profile.age} 岁` : '未填写');

watch(
  () => props.assistantSettings,
  (settings) => {
    if (!settings) {
      return;
    }
    assistantForm.name = settings.name || '';
    assistantAvatarFailed.value = false;
  },
  { immediate: true },
);

function saveAssistant() {
  emit('save-assistant', assistantForm.name);
}

function chooseAssistantAvatar() {
  assistantAvatarInput.value?.click();
}

function uploadAssistantAvatar(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) {
    return;
  }
  emit('upload-assistant-avatar', file);
}

function clearAssistantAvatar() {
  emit('clear-assistant-avatar');
}

watch(
  () => props.profile,
  (profile) => {
    if (!profile) {
      return;
    }
    profileForm.nickname = profile.nickname || '';
    profileForm.gender = profile.gender || '';
    profileForm.age = profile.age ?? null;
    profileAvatarFailed.value = false;
  },
  { immediate: true },
);

function saveProfile() {
  emit('save-profile', { ...profileForm });
}

function avatarSource(url) {
  if (!url) {
    return '';
  }
  return apiUrl(url);
}

function chooseAvatar() {
  avatarInput.value?.click();
}

function uploadAvatar(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) {
    return;
  }
  emit('upload-avatar', file);
}
</script>

<template>
  <section class="content profile-page pf2">
    <template v-if="profile">
      <div class="pf-head">
        <div>
          <h2>个人中心</h2>
          <p>管理你的个人资料与 AI 助手形象，修改后立即生效。</p>
        </div>
        <div class="pf-chips">
          <span class="pf-head-chip"><UserRound :size="13" />账号 <b>{{ profile.username }}</b></span>
        </div>
      </div>

      <section class="pf-hero">
        <span class="pf-hero-deco" aria-hidden="true"></span>
        <div class="pf-hero-avatar">
          <img
            v-if="profile.avatarUrl && !profileAvatarFailed"
            class="pf-avatar-lg pf-avatar-img"
            :src="avatarSource(profile.avatarUrl)"
            alt="用户头像"
            @error="profileAvatarFailed = true"
          />
          <span v-else class="pf-avatar-lg">{{ profile.nickname?.slice(0, 1) || 'U' }}</span>
        </div>
        <div class="pf-hero-info">
          <span class="pf-overline">MIND HARBOR · MEMBER</span>
          <div class="pf-name-row">
            <span class="pf-name">{{ profile.nickname || '未设置用户名' }}</span>
            <span class="pf-chip brand"><Shield :size="11" />{{ roleLabel }}</span>
          </div>
          <div class="pf-meta">
            <span class="pf-acct"><UserRound :size="12" />账号：{{ profile.username }}</span>
          </div>
        </div>
        <div class="pf-hero-actions">
          <button class="pf-btn pf-btn-ghost pf-btn-xs" type="button" :disabled="props.avatarUploading" @click="chooseAvatar">
            <Camera :size="13" />{{ props.avatarUploading ? '上传中...' : '更换头像' }}
          </button>
          <input
            ref="avatarInput"
            class="visually-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            @change="uploadAvatar"
          />
        </div>
        <div class="pf-facts">
          <div class="pf-fact"><span>性别</span><b>{{ genderText }}</b></div>
          <div class="pf-fact"><span>年龄</span><b>{{ ageText }}</b></div>
        </div>
      </section>

      <div class="pf-grid">
        <section class="pf-card pf-pad">
          <div class="pf-card-title">
            <span class="pf-card-ico"><UserRound :size="17" /></span>
            <div>
              <b>基本资料</b>
              <small>完善信息后保存，会同步展示在你的账号里。</small>
            </div>
          </div>
          <div class="pf-card-body">
            <div class="pf-form-grid">
              <label class="pf-field pf-span2">
                <span>用户名</span>
                <input v-model.trim="profileForm.nickname" class="pf-inp" required />
              </label>
              <label class="pf-field">
                <span>性别</span>
                <span class="pf-select-wrap">
                  <select v-model="profileForm.gender" class="pf-inp">
                    <option value="">请选择</option>
                    <option value="男">男</option>
                    <option value="女">女</option>
                    <option value="不愿透露">不愿透露</option>
                  </select>
                  <span class="pf-chev"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></span>
                </span>
              </label>
              <label class="pf-field">
                <span>年龄</span>
                <input v-model.number="profileForm.age" class="pf-inp" type="number" min="1" max="120" />
              </label>
            </div>
          </div>
          <div class="pf-card-foot">
            <span class="pf-foot-hint">资料会立即更新到你的账号。</span>
            <button class="pf-btn pf-btn-primary pf-btn-xs" type="button" @click="saveProfile">保存资料</button>
          </div>
        </section>

        <section class="pf-card pf-pad">
          <div class="pf-card-title">
            <span class="pf-card-ico gold"><Sparkles :size="17" /></span>
            <div>
              <b>AI 助手形象</b>
              <small>仅作用于你自己的对话。</small>
            </div>
          </div>
          <div class="pf-card-body">
            <div class="pf-assist-row">
              <img
                v-if="assistantSettings.avatarUrl && !assistantAvatarFailed"
                class="pf-assist-avatar"
                :src="avatarSource(assistantSettings.avatarUrl)"
                alt="助手头像"
                @error="assistantAvatarFailed = true"
              />
              <span v-else class="pf-assist-avatar pf-assist-fallback"><Sparkles :size="18" /></span>
              <div class="pf-assist-meta">
                <b>{{ assistantForm.name || '心岛' }}</b>
                <small>对话中的名字与头像实时生效</small>
              </div>
              <div class="pf-assist-actions">
                <button class="pf-btn pf-btn-ghost pf-btn-xs" type="button" :disabled="assistantSettings.saving" @click="chooseAssistantAvatar">
                  <Camera :size="13" />{{ assistantSettings.saving ? '处理中...' : '更换头像' }}
                </button>
                <button
                  v-if="assistantSettings.avatarUrl"
                  class="pf-btn pf-btn-ghost pf-btn-xs"
                  type="button"
                  :disabled="assistantSettings.saving"
                  @click="clearAssistantAvatar"
                >
                  清除头像
                </button>
              </div>
              <input
                ref="assistantAvatarInput"
                class="visually-hidden"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                @change="uploadAssistantAvatar"
              />
            </div>
            <label class="pf-field">
              <span>助手名字（最多 12 个字）</span>
              <input v-model="assistantForm.name" class="pf-inp" maxlength="12" />
            </label>
            <div class="pf-tip-note">
              <span class="pf-tip-ico"><Info :size="14" /></span>
              <span>更换头像会立即生效；名字点击下方按钮保存，聊天标题与消息旁会同步更新。</span>
            </div>
          </div>
          <div class="pf-card-foot">
            <span class="pf-foot-hint">名字最多 12 个字。</span>
            <button class="pf-btn pf-btn-primary pf-btn-xs" type="button" :disabled="assistantSettings.saving" @click="saveAssistant">
              保存助手形象
            </button>
          </div>
        </section>
      </div>

      <div class="pf-link-card">
        <span class="pf-link-ico"><Lock :size="18" /></span>
        <div class="pf-link-copy">
          <b>账号与安全</b>
          <span>修改密码、归档会话、退出登录与注销账号，已统一收拢到「设置」。</span>
        </div>
        <button class="pf-btn pf-btn-soft pf-btn-xs" type="button" @click="emit('go-settings')">
          前往设置 <ArrowRight :size="13" />
        </button>
      </div>
    </template>
    <div v-else class="pf-empty">暂无个人资料。</div>
  </section>
</template>
