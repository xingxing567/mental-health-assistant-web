<script setup>
import { reactive, ref, watch } from 'vue';
import { apiUrl } from '../api/client';
import { Sparkles } from 'lucide-vue-next';

const props = defineProps({
  profile: { type: Object, default: null },
  avatarUploading: { type: Boolean, default: false },
  /** 助手形象：{ name, avatarUrl, saving }，受控数据由 App 持有 */
  assistantSettings: { type: Object, default: () => ({ name: '心岛', avatarUrl: '', saving: false }) },
});

const emit = defineEmits(['save-profile', 'change-password', 'upload-avatar', 'save-assistant', 'upload-assistant-avatar', 'clear-assistant-avatar']);
const profileForm = reactive({ nickname: '', gender: '', age: null });
const passwordForm = reactive({ oldPassword: '', newPassword: '' });
const avatarInput = ref(null);
const assistantForm = reactive({ name: '' });
const assistantAvatarInput = ref(null);
const assistantAvatarFailed = ref(false);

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
  },
  { immediate: true },
);

function saveProfile() {
  emit('save-profile', { ...profileForm });
}

function changePassword() {
  emit('change-password', { ...passwordForm });
  passwordForm.oldPassword = '';
  passwordForm.newPassword = '';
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
  <section class="content profile-page">
    <div v-if="profile" class="profile-card">
      <div class="profile-avatar-wrap">
        <img
          v-if="profile.avatarUrl"
          class="avatar large profile-avatar-image"
          :src="avatarSource(profile.avatarUrl)"
          alt="用户头像"
        />
        <span v-else class="avatar large">{{ profile.nickname?.slice(0, 1) || 'U' }}</span>
        <button
          class="secondary small"
          type="button"
          :disabled="props.avatarUploading"
          @click="chooseAvatar"
        >
          {{ props.avatarUploading ? '上传中...' : '更换头像' }}
        </button>
        <input
          ref="avatarInput"
          class="visually-hidden"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          @change="uploadAvatar"
        />
      </div>
      <div class="profile-identity">
        <span class="eyebrow">YOUR PROFILE</span>
        <h2>{{ profile.nickname || '未设置用户名' }}</h2>
        <p>账号：{{ profile.username }}</p>
        <span class="profile-status">资料信息</span>
      </div>
    </div>

    <div v-if="profile" class="profile-grid">
      <div class="profile-form">
        <div class="profile-form-heading">
          <div>
            <span class="eyebrow">PERSONAL DETAILS</span>
            <h3>基本资料</h3>
          </div>
          <span>完善信息后保存即可</span>
        </div>
        <label>
          用户名
          <input v-model.trim="profileForm.nickname" required />
        </label>
        <label>
          性别
          <select v-model="profileForm.gender">
            <option value="">请选择</option>
            <option value="男">男</option>
            <option value="女">女</option>
            <option value="不愿透露">不愿透露</option>
          </select>
        </label>
        <label>
          年龄
          <input v-model.number="profileForm.age" min="1" max="120" type="number" />
        </label>
        <button class="primary-button" type="button" @click="saveProfile">保存资料</button>
      </div>

      <div class="profile-form profile-form-assistant">
        <div class="profile-form-heading">
          <div>
            <span class="eyebrow">COMPANION</span>
            <h3>AI 助手形象</h3>
          </div>
          <span>仅作用于你自己的对话</span>
        </div>
        <div class="assistant-preview">
          <img
            v-if="assistantSettings.avatarUrl && !assistantAvatarFailed"
            class="assistant-avatar"
            :src="avatarSource(assistantSettings.avatarUrl)"
            alt="助手头像"
            @error="assistantAvatarFailed = true"
          />
          <span v-else class="assistant-avatar assistant-avatar-fallback">
            <Sparkles :size="18" />
          </span>
          <div class="assistant-preview-meta">
            <b>{{ assistantForm.name || '心岛' }}</b>
            <small>对话中的名字与头像实时生效</small>
          </div>
          <div class="assistant-avatar-actions">
            <button class="secondary small" type="button" :disabled="assistantSettings.saving" @click="chooseAssistantAvatar">
              {{ assistantSettings.saving ? '处理中...' : '更换头像' }}
            </button>
            <button
              v-if="assistantSettings.avatarUrl"
              class="secondary small"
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
        <label>
          助手名字
          <input v-model="assistantForm.name" maxlength="12" placeholder="心岛" />
        </label>
        <button class="primary-button" type="button" :disabled="assistantSettings.saving" @click="saveAssistant">
          保存助手形象
        </button>
      </div>

      <div class="profile-form">
        <div class="profile-form-heading">
          <div>
            <span class="eyebrow">SECURITY</span>
            <h3>修改密码</h3>
          </div>
          <span>定期更新密码更安全</span>
        </div>
        <label>
          旧密码
          <input v-model="passwordForm.oldPassword" type="password" />
        </label>
        <label>
          新密码
          <input v-model="passwordForm.newPassword" minlength="6" type="password" />
        </label>
        <button class="primary-button" type="button" @click="changePassword">更新密码</button>
      </div>
    </div>

    <div v-if="!profile" class="empty-state">暂无个人资料。</div>
  </section>
</template>
