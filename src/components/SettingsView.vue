<script setup>
import { computed, reactive, ref, watch } from 'vue';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Phone,
  Sparkles,
} from 'lucide-vue-next';

const props = defineProps({
  archivedSessions: { type: Array, required: true },
  archivedVisible: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  settings: { type: Object, default: null },
  policy: { type: Object, default: null },
  saving: { type: Boolean, default: false },
  message: { type: String, default: '' },
  messageError: { type: Boolean, default: false },
});

const emit = defineEmits([
  'open-archived',
  'logout',
  'back',
  'unarchive',
  'delete',
  'save-settings',
  'submit-feedback',
  'deactivate',
  'change-password',
]);

const TABS = [
  { key: 'account', label: '账号与安全' },
  { key: 'preference', label: '偏好与外观' },
  { key: 'privacy', label: '隐私与数据' },
  { key: 'help', label: '帮助与关于' },
  { key: 'crisis', label: '危机干预' },
];

const CHAT_MODES = [
  { value: 'COMPANION', label: '温柔陪伴' },
  { value: 'ANALYTICAL', label: '理性分析' },
];

const STREAM_SPEEDS = [
  { value: 'SLOW', label: '慢速' },
  { value: 'NORMAL', label: '标准' },
  { value: 'FAST', label: '快速' },
];

const RETENTION_OPTIONS = [
  { value: 'PERMANENT', label: '永久保存' },
  { value: 'THIRTY_DAYS', label: '30 天后清理' },
];

const THEME_OPTIONS = [
  { value: 'LIGHT', label: '浅色' },
  { value: 'DARK', label: '深色' },
];

const FONT_SCALES = [
  { value: 'SMALL', label: '小' },
  { value: 'MEDIUM', label: '中' },
  { value: 'LARGE', label: '大' },
];

const FEEDBACK_TYPES = [
  { value: 'BUG', label: '问题反馈' },
  { value: 'SUGGESTION', label: '功能建议' },
  { value: 'OTHER', label: '其他' },
];

const activeSection = ref('account');
const policyOpen = ref(false);
const cacheCleared = ref(false);
const feedbackForm = reactive({ type: 'BUG', content: '', contact: '' });
const passwordForm = reactive({ oldPassword: '', newPassword: '' });

const form = reactive({
  defaultChatMode: 'COMPANION',
  streamSpeed: 'NORMAL',
  messageRetention: 'PERMANENT',
  dataConsent: false,
  theme: 'LIGHT',
  fontScale: 'MEDIUM',
  messageSound: true,
  crisisTip: true,
});

const saveSaved = computed(() => Boolean(props.message) && !props.messageError);
const saveLabel = computed(() => {
  if (props.messageError) {
    return props.message || '保存失败，请稍后重试';
  }
  if (props.saving) {
    return '保存中…';
  }
  if (props.message) {
    return props.message;
  }
  return '自动保存';
});

watch(
  () => props.settings,
  (settings) => {
    if (!settings) {
      return;
    }

    form.defaultChatMode = settings.defaultChatMode || 'COMPANION';
    form.streamSpeed = settings.streamSpeed || 'NORMAL';
    form.messageRetention = settings.messageRetention || 'PERMANENT';
    form.dataConsent = Boolean(settings.dataConsent);
    form.theme = settings.theme || 'LIGHT';
    form.fontScale = settings.fontScale || 'MEDIUM';
    form.messageSound = settings.messageSound !== false;
    form.crisisTip = settings.crisisTip !== false;
  },
  { immediate: true },
);

/** 所有偏好选项改动即保存：更新本地值后把整份表单交给 App 的保存队列。 */
function saveSettings() {
  emit('save-settings', { ...form });
}

function changeSetting(key, value) {
  if (form[key] === value) {
    return;
  }
  form[key] = value;
  saveSettings();
}

function toggleSetting(key, event) {
  changeSetting(key, Boolean(event.target.checked));
}

function updatePassword() {
  emit('change-password', { ...passwordForm });
  passwordForm.oldPassword = '';
  passwordForm.newPassword = '';
}

/** 本地缓存清理只处理前端写入的 mh- 前缀键，不影响后端数据。 */
function clearLocalCache() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith('mh-'))
    .forEach((key) => localStorage.removeItem(key));
  cacheCleared.value = true;
}

function submitFeedback() {
  if (!feedbackForm.content.trim()) {
    return;
  }

  emit('submit-feedback', {
    type: feedbackForm.type,
    content: feedbackForm.content.trim(),
    contact: feedbackForm.contact.trim() || null,
  });
  feedbackForm.content = '';
  feedbackForm.contact = '';
}
</script>

<template>
  <section class="content settings-page st2 calm-settings">
    <div class="calm-col">
      <template v-if="!archivedVisible">
        <div class="calm-tabs" role="tablist" aria-label="设置分类">
          <button
            v-for="tab in TABS"
            :key="tab.key"
            class="calm-tab"
            :class="{ on: activeSection === tab.key }"
            type="button"
            role="tab"
            :aria-selected="activeSection === tab.key"
            @click="activeSection = tab.key"
          >
            {{ tab.label }}
          </button>
          <span class="calm-auto" :class="{ saved: saveSaved, error: messageError }" role="status">
            <Check :size="12" />{{ saveLabel }}
          </span>
        </div>

        <!-- ============ 账号与安全 ============ -->
        <div v-if="activeSection === 'account'" class="calm-panel">
          <div class="calm-group">
            <div class="calm-glabel">登录密码</div>
            <div class="calm-card">
              <div class="calm-formrow">
                <div class="calm-rt">
                  <b>修改密码</b>
                  <span>定期更新密码更安全，新密码至少 6 位。</span>
                </div>
                <div class="calm-pw">
                  <label class="calm-f">
                    <span>旧密码</span>
                    <input v-model="passwordForm.oldPassword" class="calm-inp" type="password" autocomplete="current-password" />
                  </label>
                  <label class="calm-f">
                    <span>新密码</span>
                    <input v-model="passwordForm.newPassword" class="calm-inp" type="password" minlength="6" autocomplete="new-password" />
                  </label>
                  <button class="calm-btn calm-btn-primary" type="button" @click="updatePassword">更新密码</button>
                </div>
              </div>
            </div>
          </div>

          <div class="calm-group">
            <div class="calm-glabel">账号操作</div>
            <div class="calm-card">
              <button class="calm-row calm-row-btn" type="button" @click="emit('open-archived')">
                <span class="calm-rt">
                  <b>归档会话</b>
                  <span>查看、恢复或永久删除已归档的会话。</span>
                </span>
                <span class="calm-rc">
                  <span class="calm-count">{{ archivedSessions.length }}</span>
                  <span class="calm-chev"><ChevronRight :size="15" /></span>
                </span>
              </button>
              <div class="calm-row">
                <div class="calm-rt">
                  <b>退出登录</b>
                  <span>退出当前账号，下次需要重新登录。</span>
                </div>
                <div class="calm-rc">
                  <button class="calm-btn calm-btn-ghost" type="button" @click="emit('logout')">退出登录</button>
                </div>
              </div>
              <div class="calm-row">
                <div class="calm-rt">
                  <b>注销账号 <span class="calm-tag">7 天冷静期</span></b>
                  <span>提交后 7 天内重新登录即可取消；到期后个人资料会被清除，业务数据匿名保留且不可恢复。</span>
                </div>
                <div class="calm-rc">
                  <button class="calm-btn calm-btn-text calm-btn-danger" type="button" @click="emit('deactivate')">申请注销</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ============ 偏好与外观 ============ -->
        <div v-else-if="activeSection === 'preference'" class="calm-panel">
          <div class="calm-group">
            <div class="calm-glabel">对话</div>
            <div class="calm-card">
              <div class="calm-row">
                <div class="calm-rt">
                  <b>默认对话风格</b>
                  <span>新建会话时默认使用的陪伴风格，会话内可随时切换。</span>
                </div>
                <div class="calm-rc">
                  <div class="calm-seg">
                    <button
                      v-for="mode in CHAT_MODES"
                      :key="mode.value"
                      type="button"
                      :class="{ on: form.defaultChatMode === mode.value }"
                      @click="changeSetting('defaultChatMode', mode.value)"
                    >
                      {{ mode.label }}
                    </button>
                  </div>
                </div>
              </div>
              <div class="calm-row">
                <div class="calm-rt">
                  <b>回复显示速度</b>
                  <span>AI 回复逐字显示的节奏。</span>
                </div>
                <div class="calm-rc">
                  <div class="calm-seg">
                    <button
                      v-for="speed in STREAM_SPEEDS"
                      :key="speed.value"
                      type="button"
                      :class="{ on: form.streamSpeed === speed.value }"
                      @click="changeSetting('streamSpeed', speed.value)"
                    >
                      {{ speed.label }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="calm-group">
            <div class="calm-glabel">外观与提醒</div>
            <div class="calm-card">
              <div class="calm-row">
                <div class="calm-rt">
                  <b>主题</b>
                  <span>深色模式适合夜间使用，选择后立即生效。</span>
                </div>
                <div class="calm-rc">
                  <div class="calm-themes">
                    <button
                      v-for="theme in THEME_OPTIONS"
                      :key="theme.value"
                      class="calm-theme"
                      :class="{ on: form.theme === theme.value }"
                      type="button"
                      @click="changeSetting('theme', theme.value)"
                    >
                      <span class="calm-sw" :class="theme.value === 'DARK' ? 'dark' : 'light'"><i></i><i></i></span>
                      {{ theme.label }}
                    </button>
                  </div>
                </div>
              </div>
              <div class="calm-row">
                <div class="calm-rt">
                  <b>字体大小</b>
                  <span>调整页面文字大小，选择后立即生效。</span>
                </div>
                <div class="calm-rc">
                  <div class="calm-fonts">
                    <button
                      v-for="scale in FONT_SCALES"
                      :key="scale.value"
                      class="calm-font"
                      :class="{ on: form.fontScale === scale.value }"
                      type="button"
                      @click="changeSetting('fontScale', scale.value)"
                    >
                      <b>Aa</b><small>{{ scale.label }}</small>
                    </button>
                  </div>
                </div>
              </div>
              <div class="calm-row">
                <div class="calm-rt">
                  <b>消息提示音</b>
                  <span>AI 回复完成时播放一声轻提示音。</span>
                </div>
                <div class="calm-rc">
                  <label class="calm-switch">
                    <input type="checkbox" :checked="form.messageSound" @change="toggleSetting('messageSound', $event)" />
                    <span class="calm-track"></span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ============ 隐私与数据 ============ -->
        <div v-else-if="activeSection === 'privacy'" class="calm-panel">
          <div class="calm-group">
            <div class="calm-glabel">消息与数据</div>
            <div class="calm-card">
              <div class="calm-row">
                <div class="calm-rt">
                  <b>消息保存策略</b>
                  <span>选择 30 天后清理时，历史会话由后台定时任务分批回收。</span>
                </div>
                <div class="calm-rc">
                  <div class="calm-seg">
                    <button
                      v-for="option in RETENTION_OPTIONS"
                      :key="option.value"
                      type="button"
                      :class="{ on: form.messageRetention === option.value }"
                      @click="changeSetting('messageRetention', option.value)"
                    >
                      {{ option.label }}
                    </button>
                  </div>
                </div>
              </div>
              <div class="calm-row">
                <div class="calm-rt">
                  <b>匿名数据授权</b>
                  <span>允许匿名使用对话数据优化知识库，不包含可识别身份的信息。</span>
                </div>
                <div class="calm-rc">
                  <label class="calm-switch">
                    <input type="checkbox" :checked="form.dataConsent" @change="toggleSetting('dataConsent', $event)" />
                    <span class="calm-track"></span>
                  </label>
                </div>
              </div>
              <div class="calm-row">
                <div class="calm-rt">
                  <b>本地缓存</b>
                  <span>清除浏览器保存的公告已读状态等前端缓存，不影响账号数据。</span>
                </div>
                <div class="calm-rc">
                  <button class="calm-btn calm-btn-ghost" type="button" :disabled="cacheCleared" @click="clearLocalCache">
                    {{ cacheCleared ? '已清理' : '清理缓存' }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="calm-group">
            <div class="calm-glabel">协议与说明</div>
            <div class="calm-card">
              <button class="calm-policy-row" type="button" :aria-expanded="policyOpen" @click="policyOpen = !policyOpen">
                <span class="calm-rt">
                  <b>数据隐私协议查看</b>
                  <span>查看隐私协议、数据用途说明与免责声明。</span>
                </span>
                <span class="calm-policy-right">
                  {{ policyOpen ? '收起' : '展开' }}
                  <span class="calm-chev" :class="{ open: policyOpen }"><ChevronDown :size="14" /></span>
                </span>
              </button>
              <div v-if="policyOpen" class="calm-policy-body">
                <div class="calm-pb">
                  <b>隐私协议</b>
                  <p>{{ policy?.privacyPolicy || '暂未配置隐私协议内容。' }}</p>
                </div>
                <div class="calm-pb">
                  <b>数据用途说明</b>
                  <p>{{ policy?.dataUsage || '暂未配置数据用途说明。' }}</p>
                </div>
                <div class="calm-pb">
                  <b>隐私说明</b>
                  <p>对话与日记仅用于提供陪伴服务和你的自我觉察，不会对外泄露或用于商业用途。</p>
                </div>
                <div class="calm-pb">
                  <b>免责声明</b>
                  <p>{{ policy?.disclaimer || '本服务不构成医学诊断或治疗建议。' }}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ============ 帮助与关于 ============ -->
        <div v-else-if="activeSection === 'help'" class="calm-panel">
          <div class="calm-group">
            <div class="calm-glabel">帮助与反馈</div>
            <div class="calm-card">
              <form class="calm-fb" @submit.prevent="submitFeedback">
                <div class="calm-fb-row">
                  <div class="calm-rt">
                    <b>反馈类型</b>
                    <span>遇到问题或有想加的功能，告诉我们。</span>
                  </div>
                  <div class="calm-seg">
                    <button
                      v-for="option in FEEDBACK_TYPES"
                      :key="option.value"
                      type="button"
                      :class="{ on: feedbackForm.type === option.value }"
                      @click="feedbackForm.type = option.value"
                    >
                      {{ option.label }}
                    </button>
                  </div>
                </div>
                <label class="calm-fb-field">
                  <span>反馈内容（最多 2000 字）</span>
                  <textarea v-model="feedbackForm.content" class="calm-inp" rows="4" maxlength="2000" />
                </label>
                <label class="calm-fb-field">
                  <span>联系方式（可选）</span>
                  <input v-model="feedbackForm.contact" class="calm-inp" maxlength="200" />
                </label>
                <div class="calm-fb-foot">
                  <span class="calm-hint">反馈会提交给管理员查看和处理。</span>
                  <button class="calm-btn calm-btn-primary" type="submit" :disabled="!feedbackForm.content.trim()">提交反馈</button>
                </div>
              </form>
            </div>
          </div>

          <div class="calm-group">
            <div class="calm-glabel">关于心岛</div>
            <div class="calm-card calm-card-pad">
              <div class="calm-about-head">
                <span class="calm-about-logo"><Sparkles :size="18" /></span>
                <div class="calm-about-name"><b>心岛</b><small>MINDHARBOR</small></div>
              </div>
              <div class="calm-about-text">
                <p>MindHarbor 心理健康助手，提供心理陪伴、科普与自我调节建议。</p>
                <p>{{ policy?.disclaimer || '本服务仅提供心理陪伴与科普，不进行医学诊断，不能替代专业医疗诊断。' }}</p>
              </div>
              <div class="calm-about-foot">
                <span class="calm-hint">如果正处于危机中，请优先联系专业援助。</span>
                <button class="calm-link" type="button" @click="activeSection = 'crisis'">
                  查看援助热线 <ArrowRight :size="12" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- ============ 危机干预 ============ -->
        <div v-else-if="activeSection === 'crisis'" class="calm-panel">
          <div class="calm-group">
            <div class="calm-glabel">求助渠道</div>
            <div class="calm-card calm-crisis-card">
              <h4>需要帮助时</h4>
              <p>如果出现强烈的自伤念头，请优先联系专业援助，或让身边的人陪你去最近的医院急诊。</p>
              <div class="calm-hotlines">
                <span v-for="hotline in (policy?.hotlines || [])" :key="hotline" class="calm-hotline">
                  <Phone :size="14" />{{ hotline }}
                </span>
                <span v-if="!(policy?.hotlines || []).length" class="calm-hotline-empty">暂未配置援助热线，请拨打当地急救电话。</span>
              </div>
              <p class="calm-note">热线信息来自系统配置，号码如有变动以官方公布为准。</p>
            </div>
          </div>

          <div class="calm-group">
            <div class="calm-glabel">需要立即求助的情况</div>
            <div class="calm-card">
              <ul class="calm-guide-list">
                <li>已经出现伤害自己的念头或具体计划</li>
                <li>控制不住想伤害自己，或已经受伤</li>
                <li>觉得自己无法保证当下是安全的</li>
              </ul>
            </div>
          </div>

          <div class="calm-group">
            <div class="calm-card">
              <div class="calm-row">
                <div class="calm-rt">
                  <b>危机干预提示开关</b>
                  <span>开启后，每次进入对话页面都会展示心理求助热线。</span>
                </div>
                <div class="calm-rc">
                  <label class="calm-switch">
                    <input type="checkbox" :checked="form.crisisTip" @change="toggleSetting('crisisTip', $event)" />
                    <span class="calm-track"></span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- ============ 归档会话 ============ -->
      <template v-else>
        <div class="calm-arch">
          <div class="calm-arch-head">
            <button class="calm-btn calm-btn-ghost calm-btn-sm" type="button" @click="emit('back')">
              <ArrowLeft :size="13" />返回设置
            </button>
            <h3>归档会话 <span class="calm-count">{{ archivedSessions.length }} 个会话</span></h3>
            <p>归档会话不会出现在“我的会话”中，恢复后即可继续使用。</p>
          </div>
          <div v-if="loading" class="calm-empty">正在加载归档会话...</div>
          <div v-else-if="!archivedSessions.length" class="calm-empty">暂无归档会话。</div>
          <div v-else class="calm-card">
            <article v-for="session in archivedSessions" :key="session.id" class="calm-arch-item">
              <div class="calm-arch-main">
                <b>{{ session.name }}</b>
                <p>{{ session.preview || '暂无会话摘要' }}</p>
              </div>
              <div class="calm-rc">
                <button class="calm-btn calm-btn-ghost calm-btn-sm" type="button" @click="emit('unarchive', session)">取消归档</button>
                <button class="calm-btn calm-btn-text calm-btn-danger" type="button" @click="emit('delete', session)">永久删除</button>
              </div>
            </article>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>
