<script setup>
import { computed, reactive, ref, watch } from 'vue';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  LifeBuoy,
  Lock,
  LogOut,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Type,
  UserRound,
  Wind,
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
  username: { type: String, default: '' },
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

const SETTINGS_SECTIONS = [
  { key: 'account', label: '账号与安全', desc: '密码、归档与注销', icon: Lock },
  { key: 'preference', label: '偏好与外观', desc: '对话风格、主题与提醒', icon: MessageCircle },
  { key: 'privacy', label: '隐私与数据', desc: '保存策略、授权与缓存', icon: Shield },
  { key: 'help', label: '帮助与关于', desc: '反馈与产品说明', icon: CircleHelp },
  { key: 'crisis', label: '危机干预', desc: '求助提示与援助热线', icon: LifeBuoy },
];

const PANEL_HEADS = {
  account: { title: '账号与安全', desc: '管理登录密码、归档会话与账号相关操作。', save: false },
  preference: { title: '偏好与外观', desc: '统一管理对话风格、界面主题、字体与消息提醒。', save: true },
  privacy: { title: '隐私与数据', desc: '管理消息保存策略、数据授权与本地缓存。', save: true },
  help: { title: '帮助与关于', desc: '提交问题与建议，了解产品说明与使用帮助。', save: false },
  crisis: { title: '危机干预', desc: '设置求助提示，随时可以找到专业援助渠道。', save: true },
};

const CHAT_MODES = [
  { value: 'COMPANION', label: '温柔陪伴', desc: '先接住情绪，再陪你慢慢说' },
  { value: 'ANALYTICAL', label: '理性分析', desc: '一起理清想法，找到下一步' },
];

const STREAM_SPEEDS = [
  { value: 'SLOW', label: '慢速', desc: '逐字浮现' },
  { value: 'NORMAL', label: '标准', desc: '平衡节奏' },
  { value: 'FAST', label: '快速', desc: '立即显示' },
];

const RETENTION_OPTIONS = [
  { value: 'PERMANENT', label: '永久保存对话', desc: '历史会话一直保留，直到你手动删除' },
  { value: 'THIRTY_DAYS', label: '30 天后自动清理历史会话', desc: '到期后由后台定时任务分批回收' },
];

const THEME_OPTIONS = [
  { value: 'LIGHT', label: '浅色模式' },
  { value: 'DARK', label: '深色模式' },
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

const currentHead = computed(() => PANEL_HEADS[activeSection.value]);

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

function saveSettings() {
  emit('save-settings', { ...form });
}

/** 主题与字号选择后立即保存；其余偏好走右上角「保存设置」。 */
function pickTheme(value) {
  if (form.theme === value) {
    return;
  }
  form.theme = value;
  saveSettings();
}

function pickFontScale(value) {
  if (form.fontScale === value) {
    return;
  }
  form.fontScale = value;
  saveSettings();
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
  <section class="content settings-page st2">
    <div class="st-page-head">
      <div>
        <h2>设置</h2>
        <p>账号、偏好、隐私与求助入口，都在这里统一管理。</p>
      </div>
      <div class="st-page-chips">
        <span class="st-page-chip"><UserRound :size="13" />账号 <b>{{ username }}</b></span>
      </div>
    </div>
    <div class="st-shell" :class="{ archived: archivedVisible }">
      <aside v-if="!archivedVisible" class="st-nav" aria-label="设置分类">
        <div class="st-nav-list">
          <button
            v-for="item in SETTINGS_SECTIONS"
            :key="item.key"
            class="st-snav"
            :class="{ on: activeSection === item.key }"
            type="button"
            @click="activeSection = item.key"
          >
            <span class="st-snav-ico"><component :is="item.icon" :size="15" /></span>
            <span class="st-snav-copy">
              <b>{{ item.label }}</b>
              <small>{{ item.desc }}</small>
            </span>
            <span v-if="item.key === 'account' && archivedSessions.length" class="st-snav-badge">{{ archivedSessions.length }}</span>
          </button>
        </div>
        <div class="st-nav-end">
          <div class="st-art" aria-hidden="true">
            <svg viewBox="0 0 120 120" fill="none">
              <circle cx="60" cy="60" r="46" stroke="rgba(47,107,88,.13)" stroke-width="1" />
              <circle cx="60" cy="60" r="31" stroke="rgba(176,134,68,.24)" stroke-width="1" />
              <circle cx="60" cy="60" r="17" stroke="rgba(47,107,88,.10)" stroke-width="1" />
              <circle cx="60" cy="60" r="5.5" fill="rgba(216,176,106,.32)" />
              <path d="M60 4v12M60 104v12M4 60h12M104 60h12" stroke="rgba(47,107,88,.16)" stroke-width="1" stroke-linecap="round" />
            </svg>
            <p>设置会随账号保存，<br />换设备登录后依然生效。</p>
          </div>
          <div class="st-help">
            <div class="st-help-head"><LifeBuoy :size="14" /><b>需要帮助？</b></div>
            <p>心理援助热线与求助指引，随时可查。</p>
            <button class="st-help-btn" type="button" @click="activeSection = 'crisis'">
              查看援助热线 <ArrowRight :size="12" />
            </button>
          </div>
          <div class="st-brand">心岛 MINDHARBOR</div>
        </div>
      </aside>

      <div class="st-main">
        <div v-if="!archivedVisible" class="st-head">
          <div>
            <h3>{{ currentHead.title }}</h3>
            <p>{{ currentHead.desc }}</p>
          </div>
          <div v-if="currentHead.save" class="st-save">
            <span v-if="message" class="st-save-msg" :class="{ error: messageError }">{{ message }}</span>
            <button class="st-btn st-btn-primary st-btn-save" type="button" :disabled="saving" @click="saveSettings">
              {{ saving ? '保存中...' : '保存设置' }}
            </button>
          </div>
        </div>

        <div class="st-scroll">
          <template v-if="!archivedVisible">
            <!-- ============ 账号与安全 ============ -->
            <div v-if="activeSection === 'account'" class="st-panel">
              <section class="st-card st-pad">
                <div class="st-card-title">
                  <span class="st-card-ico"><Lock :size="17" /></span>
                  <div>
                    <b>修改密码</b>
                    <small>定期更新密码更安全，新密码至少 6 位。</small>
                  </div>
                </div>
                <div class="st-pw-grid">
                  <label class="st-field">
                    <span>旧密码</span>
                    <span class="st-input-ico">
                      <span class="st-pre"><Lock :size="15" /></span>
                      <input v-model="passwordForm.oldPassword" class="st-inp" type="password" autocomplete="current-password" />
                    </span>
                  </label>
                  <label class="st-field">
                    <span>新密码</span>
                    <span class="st-input-ico">
                      <span class="st-pre"><Lock :size="15" /></span>
                      <input v-model="passwordForm.newPassword" class="st-inp" type="password" minlength="6" autocomplete="new-password" />
                    </span>
                  </label>
                </div>
                <div class="st-pw-foot">
                  <span class="st-foot-hint">修改成功后，下次登录请使用新密码。</span>
                  <button class="st-btn st-btn-primary st-btn-xs" type="button" @click="updatePassword">更新密码</button>
                </div>
              </section>

              <section class="st-card st-list-card">
                <div class="st-list-head">
                  <span class="st-card-ico"><UserRound :size="17" /></span>
                  <div class="st-card-title">
                    <div>
                      <b>会话与账号</b>
                      <small>归档会话不会出现在会话列表中，恢复后即可继续使用。</small>
                    </div>
                  </div>
                </div>
                <button class="st-row clickable" type="button" @click="emit('open-archived')">
                  <span class="st-row-ico brand"><Archive :size="17" /></span>
                  <span class="st-row-copy">
                    <span class="st-row-title">归档会话</span>
                    <span class="st-row-desc">查看、恢复或永久删除已归档的会话。</span>
                  </span>
                  <span class="st-row-actions">
                    <span class="st-row-count">{{ archivedSessions.length }}</span>
                    <span class="st-row-chev"><ChevronRight :size="15" /></span>
                  </span>
                </button>
                <div class="st-row">
                  <span class="st-row-ico"><LogOut :size="17" /></span>
                  <div class="st-row-copy">
                    <div class="st-row-title">退出登录</div>
                    <div class="st-row-desc">退出当前账号，下次需要重新登录。</div>
                  </div>
                  <div class="st-row-actions">
                    <button class="st-btn st-btn-ghost st-btn-xs" type="button" @click="emit('logout')">退出登录</button>
                  </div>
                </div>
                <div class="st-row">
                  <span class="st-row-ico coral"><Trash2 :size="17" /></span>
                  <div class="st-row-copy">
                    <div class="st-row-title">注销账号 <span class="st-chip coral">不可恢复</span></div>
                    <div class="st-row-desc">
                      注销后账号不可恢复，昵称、头像等个人信息会被清除；<br />
                      聊天、日记与测评数据将匿名化保留，不再与你的身份关联。
                    </div>
                  </div>
                  <div class="st-row-actions">
                    <button class="st-btn st-btn-danger st-btn-xs" type="button" @click="emit('deactivate')">申请注销</button>
                  </div>
                </div>
              </section>
            </div>

            <!-- ============ 偏好与外观 ============ -->
            <div v-else-if="activeSection === 'preference'" class="st-panel">
              <div class="st-grid">
                <section class="st-opt">
                  <div class="st-opt-head">
                    <span class="st-opt-ico"><MessageCircle :size="17" /></span>
                    <div>
                      <b>AI 对话角色默认模式</b>
                      <small>新建会话时默认使用的陪伴风格，会话内仍可随时切换。</small>
                    </div>
                  </div>
                  <div class="st-choice-grid two">
                    <button
                      v-for="mode in CHAT_MODES"
                      :key="mode.value"
                      class="st-choice"
                      :class="{ on: form.defaultChatMode === mode.value }"
                      type="button"
                      @click="form.defaultChatMode = mode.value"
                    >
                      <b>{{ mode.label }}</b>
                      <small>{{ mode.desc }}</small>
                    </button>
                  </div>
                </section>

                <section class="st-opt">
                  <div class="st-opt-head">
                    <span class="st-opt-ico"><Wind :size="17" /></span>
                    <div>
                      <b>流式输出打字速度</b>
                      <small>调整 AI 回复逐字显示的快慢。</small>
                    </div>
                  </div>
                  <div class="st-choice-grid">
                    <button
                      v-for="speed in STREAM_SPEEDS"
                      :key="speed.value"
                      class="st-choice"
                      :class="{ on: form.streamSpeed === speed.value }"
                      type="button"
                      @click="form.streamSpeed = speed.value"
                    >
                      <b>{{ speed.label }}</b>
                      <small>{{ speed.desc }}</small>
                    </button>
                  </div>
                </section>

                <section class="st-opt">
                  <div class="st-opt-head">
                    <span class="st-opt-ico"><Sun :size="17" /></span>
                    <div>
                      <b>主题切换</b>
                      <small>深色模式适合夜间使用，选择后立即保存。</small>
                    </div>
                  </div>
                  <div class="st-theme-grid">
                    <button
                      v-for="theme in THEME_OPTIONS"
                      :key="theme.value"
                      class="st-theme-choice"
                      :class="{ on: form.theme === theme.value }"
                      type="button"
                      :disabled="saving"
                      @click="pickTheme(theme.value)"
                    >
                      <span class="st-theme-thumb" :class="theme.value === 'DARK' ? 'dark' : 'light'">
                        <span class="st-t-side"></span>
                        <span class="st-t-main">
                          <span class="st-t-bar"></span>
                          <span class="st-t-bar"></span>
                          <span class="st-t-bar"></span>
                        </span>
                      </span>
                      <span class="st-theme-label">
                        {{ theme.label }}
                        <span class="st-theme-check"><Check :size="10" /></span>
                      </span>
                    </button>
                  </div>
                </section>

                <section class="st-opt">
                  <div class="st-opt-head">
                    <span class="st-opt-ico"><Type :size="17" /></span>
                    <div>
                      <b>字体大小</b>
                      <small>调整页面文字大小，保存后立即生效。</small>
                    </div>
                  </div>
                  <div class="st-font-grid">
                    <button
                      v-for="scale in FONT_SCALES"
                      :key="scale.value"
                      class="st-font-choice"
                      :class="{ on: form.fontScale === scale.value }"
                      type="button"
                      :disabled="saving"
                      @click="pickFontScale(scale.value)"
                    >
                      <span class="st-aa">Aa</span>
                      <small>{{ scale.label }}</small>
                    </button>
                  </div>
                  <p class="st-font-sample">示例：今天的情绪也值得被好好听见。</p>
                </section>
              </div>

              <div class="st-toggle-row">
                <div class="st-toggle-left">
                  <span class="st-row-ico"><Bell :size="17" /></span>
                  <div class="st-toggle-copy">
                    <b>消息提示音</b>
                    <small>AI 回复完成时播放一声轻提示音。</small>
                  </div>
                </div>
                <label class="st-switch">
                  <input v-model="form.messageSound" type="checkbox" />
                  <span class="st-track"></span>
                </label>
              </div>
            </div>

            <!-- ============ 隐私与数据 ============ -->
            <div v-else-if="activeSection === 'privacy'" class="st-panel">
              <div class="st-grid">
                <section class="st-opt">
                  <div class="st-opt-head">
                    <span class="st-opt-ico"><Archive :size="17" /></span>
                    <div>
                      <b>消息保存策略</b>
                      <small>选择 30 天清理时，历史会话会由后台定时任务按批次回收。</small>
                    </div>
                  </div>
                  <div class="st-choice-stack">
                    <button
                      v-for="option in RETENTION_OPTIONS"
                      :key="option.value"
                      class="st-choice"
                      :class="{ on: form.messageRetention === option.value }"
                      type="button"
                      @click="form.messageRetention = option.value"
                    >
                      <b>{{ option.label }}</b>
                      <small>{{ option.desc }}</small>
                    </button>
                  </div>
                </section>

                <section class="st-opt">
                  <div class="st-opt-head">
                    <span class="st-opt-ico"><Shield :size="17" /></span>
                    <div>
                      <b>匿名数据授权</b>
                      <small>允许匿名使用对话数据优化知识库，默认关闭，不包含可识别身份的信息。</small>
                    </div>
                  </div>
                  <div class="st-toggle-row inner">
                    <div class="st-toggle-copy">
                      <b>开启匿名数据授权</b>
                      <small>不会收集可识别你身份的信息，可随时关闭。</small>
                    </div>
                    <label class="st-switch">
                      <input v-model="form.dataConsent" type="checkbox" />
                      <span class="st-track"></span>
                    </label>
                  </div>
                </section>
              </div>

              <div class="st-policy">
                <button class="st-policy-sum" type="button" :aria-expanded="policyOpen" @click="policyOpen = !policyOpen">
                  <span class="st-card-ico"><Shield :size="17" /></span>
                  <span class="st-policy-copy">
                    <b>数据隐私协议查看</b>
                    <small>查看隐私协议、数据用途说明与免责声明。</small>
                  </span>
                  <span class="st-policy-right">
                    {{ policyOpen ? '收起' : '展开' }}
                    <span class="st-chev" :class="{ open: policyOpen }"><ChevronDown :size="14" /></span>
                  </span>
                </button>
                <div v-if="policyOpen" class="st-policy-body">
                  <div class="st-policy-block">
                    <h4><Shield :size="13" />隐私协议</h4>
                    <p>{{ policy?.privacyPolicy || '暂未配置隐私协议内容。' }}</p>
                  </div>
                  <div class="st-policy-block">
                    <h4><CircleHelp :size="13" />数据用途说明</h4>
                    <p>{{ policy?.dataUsage || '暂未配置数据用途说明。' }}</p>
                  </div>
                  <div class="st-policy-block">
                    <h4><Lock :size="13" />隐私说明</h4>
                    <p>对话与日记仅用于提供陪伴服务和你的自我觉察，不会对外泄露或用于商业用途。</p>
                  </div>
                  <div class="st-policy-block">
                    <h4><Shield :size="13" />免责声明</h4>
                    <p>{{ policy?.disclaimer || '本服务不构成医学诊断或治疗建议。' }}</p>
                  </div>
                </div>
              </div>

              <div class="st-toggle-row">
                <div class="st-toggle-left">
                  <span class="st-row-ico"><RotateCcw :size="17" /></span>
                  <div class="st-toggle-copy">
                    <b>本地缓存清理</b>
                    <small>清除浏览器中保存的公告已读状态等前端缓存，不影响账号数据。</small>
                  </div>
                </div>
                <button class="st-btn st-btn-soft st-btn-xs" type="button" :disabled="cacheCleared" @click="clearLocalCache">
                  {{ cacheCleared ? '已清理' : '清理缓存' }}
                </button>
              </div>
            </div>

            <!-- ============ 帮助与关于 ============ -->
            <div v-else-if="activeSection === 'help'" class="st-panel">
              <div class="st-help-grid">
                <section class="st-card st-pad">
                  <div class="st-card-title">
                    <span class="st-card-ico"><MessageSquarePlus :size="17" /></span>
                    <div>
                      <b>帮助与反馈</b>
                      <small>遇到问题或有想加的功能，告诉我们。</small>
                    </div>
                  </div>
                  <form class="st-feedback" @submit.prevent="submitFeedback">
                    <div class="st-field">
                      <span>反馈类型</span>
                      <div class="st-seg">
                        <button
                          v-for="option in FEEDBACK_TYPES"
                          :key="option.value"
                          class="st-seg-btn"
                          :class="{ on: feedbackForm.type === option.value }"
                          type="button"
                          @click="feedbackForm.type = option.value"
                        >
                          {{ option.label }}
                        </button>
                      </div>
                    </div>
                    <label class="st-field">
                      <span>反馈内容（最多 2000 字）</span>
                      <textarea v-model="feedbackForm.content" class="st-inp" rows="5" maxlength="2000" />
                    </label>
                    <label class="st-field">
                      <span>联系方式（可选）</span>
                      <input v-model="feedbackForm.contact" class="st-inp" maxlength="200" />
                    </label>
                    <div class="st-form-actions">
                      <span class="st-foot-hint">反馈会提交给管理员查看和处理。</span>
                      <button class="st-btn st-btn-primary st-btn-xs" type="submit" :disabled="!feedbackForm.content.trim()">提交反馈</button>
                    </div>
                  </form>
                </section>

                <section class="st-card st-pad st-about">
                  <div class="st-brand-line">
                    <span class="st-about-logo"><Sparkles :size="20" /></span>
                    <div class="st-about-name"><b>心岛</b><small>MINDHARBOR</small></div>
                  </div>
                  <div class="st-about-text">
                    <p>MindHarbor 心理健康助手，提供心理陪伴、科普与自我调节建议。</p>
                    <p>{{ policy?.disclaimer || '本服务仅提供心理陪伴与科普，不进行医学诊断，不能替代专业医疗诊断。' }}</p>
                  </div>
                  <div class="st-help-crisis">
                    <div class="st-help-crisis-head"><LifeBuoy :size="15" />需要心理援助？</div>
                    <p>如果正处于危机中，请优先联系专业援助，或让身边的人陪你去最近的医院急诊。</p>
                    <button class="st-btn" type="button" @click="activeSection = 'crisis'">
                      查看援助热线 <ArrowRight :size="12" />
                    </button>
                  </div>
                </section>
              </div>
            </div>

            <!-- ============ 危机干预 ============ -->
            <div v-else-if="activeSection === 'crisis'" class="st-panel">
              <div class="st-crisis-grid">
                <div class="st-crisis-hero">
                  <span class="st-crisis-ico"><LifeBuoy :size="20" /></span>
                  <div class="st-crisis-main">
                    <h3>需要帮助时</h3>
                    <p>如果出现强烈的自伤念头，请优先联系专业援助，或让身边的人陪你去最近的医院急诊。</p>
                    <div class="st-hotline-list">
                      <span v-for="hotline in (policy?.hotlines || [])" :key="hotline" class="st-hotline">
                        <Phone :size="14" />{{ hotline }}
                      </span>
                      <span v-if="!(policy?.hotlines || []).length" class="st-hotline-empty">暂未配置援助热线，请拨打当地急救电话。</span>
                    </div>
                    <p class="st-hotline-note">热线信息来自系统配置，号码如有变动以官方公布为准。</p>
                  </div>
                </div>
                <section class="st-card st-guide-card">
                  <div class="st-card-title">
                    <span class="st-card-ico"><Shield :size="17" /></span>
                    <div>
                      <b>需要立即求助的情况</b>
                      <small>出现任一情况时，请优先保证安全，不要独自硬扛。</small>
                    </div>
                  </div>
                  <ul class="st-guide-list">
                    <li>已经出现伤害自己的念头或具体计划</li>
                    <li>控制不住想伤害自己，或已经受伤</li>
                    <li>觉得自己无法保证当下是安全的</li>
                  </ul>
                </section>
              </div>

              <div class="st-toggle-row">
                <div class="st-toggle-left">
                  <span class="st-row-ico brand"><Bell :size="17" /></span>
                  <div class="st-toggle-copy">
                    <b>危机干预提示开关</b>
                    <small>开启后，每次进入对话页面都会展示心理求助热线。</small>
                  </div>
                </div>
                <label class="st-switch">
                  <input v-model="form.crisisTip" type="checkbox" />
                  <span class="st-track"></span>
                </label>
              </div>
            </div>
          </template>

          <!-- ============ 归档会话 ============ -->
          <div v-else class="st-arch">
            <div class="st-arch-head">
              <div class="st-arch-head-left">
                <button class="st-btn st-btn-ghost st-btn-xs" type="button" @click="emit('back')">
                  <ArrowLeft :size="13" />返回设置
                </button>
                <div class="st-arch-title-row">
                  <h3>归档会话</h3>
                  <span class="st-chip neutral">{{ archivedSessions.length }} 个会话</span>
                </div>
                <p>归档会话不会出现在「我的会话」中，恢复后即可继续使用。</p>
              </div>
            </div>
            <div v-if="loading" class="st-empty">正在加载归档会话...</div>
            <div v-else-if="!archivedSessions.length" class="st-empty">暂无归档会话。</div>
            <div v-else class="st-arch-list">
              <article v-for="session in archivedSessions" :key="session.id" class="st-arch-item">
                <div class="st-arch-main">
                  <b>{{ session.name }}</b>
                  <p>{{ session.preview || '暂无会话摘要' }}</p>
                </div>
                <div class="st-row-actions">
                  <button class="st-btn st-btn-ghost st-btn-xs" type="button" @click="emit('unarchive', session)">
                    <RotateCcw :size="13" />取消归档
                  </button>
                  <button class="st-btn st-btn-danger st-btn-xs" type="button" @click="emit('delete', session)">
                    <Trash2 :size="13" />永久删除
                  </button>
                </div>
              </article>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
