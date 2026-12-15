<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import {
  Archive,
  ArrowDown,
  Bookmark,
  Check,
  Copy,
  FileDown,
  FileText,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-vue-next';

import { apiUrl } from '../api/client';

const props = defineProps({
  sessions: { type: Array, required: true },
  messages: { type: Array, required: true },
  favorites: { type: Array, required: true },
  pending: { type: Boolean, default: false },
  queue: { type: Array, default: () => [] },
  currentSessionId: { type: [Number, String], default: null },
  mode: { type: String, default: 'COMPANION' },
  disclaimerVisible: { type: Boolean, default: false },
  /** 助手形象（用户在个人中心自定义），未设置时回退「心岛」 */
  assistant: {
    type: Object,
    default: () => ({ name: '心岛', avatarUrl: '' }),
  },
  crisisTip: { type: Boolean, default: false },
  hotlines: { type: Array, default: () => [] },
  drawerOpen: { type: Boolean, default: false },
});

/** 助手头像加载失败时回退 Sparkles；URL 变化后重置，允许新头像重试 */
const assistantAvatarFailed = ref(false);
watch(
  () => props.assistant?.avatarUrl,
  () => { assistantAvatarFailed.value = false; },
);

const emit = defineEmits([
  'create',
  'open',
  'archive',
  'send',
  'clear',
  'mode',
  'favorite',
  'load-favorites',
  'rename',
  'pin',
  'export',
  'queue-edit',
  'queue-edit-start',
  'queue-edit-end',
  'queue-remove',
  'close-drawer',
]);

const input = ref('');
/** 会话列表默认 260（原 320）：右栏展开后仍需给聊天面板留出可读宽度。范围 220–420。 */
const sessionWidth = ref(260);
/** 右侧「会话信息」面板：默认收起，可拖拽改宽（240–420，与左侧会话列同一套交互）。 */
const asideOpen = ref(false);
const asideWidth = ref(300);
const ASIDE_MIN = 240;
const ASIDE_MAX = 420;

function startAsideResize(event) {
  const startX = event.clientX;
  const startWidth = asideWidth.value;
  // 拖拽期间关掉 grid 过渡，否则面板会「追不上」指针
  const layout = event.currentTarget.closest('.chat-layout');
  if (layout) {
    layout.classList.add('resizing');
  }

  const move = (moveEvent) => {
    // 向左拖 = 变宽，所以是 startX - clientX
    const next = startWidth + (startX - moveEvent.clientX);
    asideWidth.value = Math.min(ASIDE_MAX, Math.max(ASIDE_MIN, next));
  };

  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    if (layout) {
      layout.classList.remove('resizing');
    }
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
}

const modeLabel = computed(() => (props.mode === 'ANALYTICAL' ? '理性分析' : '温柔陪伴'));

/** 引导话题：点击后**填入输入框**，由用户修改后自己发送。 */
const TOPICS = [
  '最近睡眠不太好，想找人聊聊',
  '工作压力有点大，帮我理一理',
  '有件小事让我心里不太舒服',
  '想跟今天的自己说几句话',
];

/** 复制 AI 回复文字 */
async function copyMessage(message) {
  const text = message.content || '';
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  copyDoneId.value = message.id;
  setTimeout(() => { if (copyDoneId.value === message.id) copyDoneId.value = null; }, 1600);
}

const copyDoneId = ref(null);

function sendTopic(topic) {
  input.value = topic;
  nextTick(() => {
    const ta = document.querySelector('.composer textarea');
    if (ta) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  });
}

/** 顶栏的面板按钮在 App.vue，需要能切换这里的 asideOpen */
function toggleAside() {
  asideOpen.value = !asideOpen.value;
}
defineExpose({ toggleAside, asideOpen });
const renamingId = ref(null);
const renameValue = ref('');
/** 正在行内编辑的排队消息 id 与草稿。 */
const editingQueueId = ref(null);
const editingQueueText = ref('');

function startQueueEdit(item) {
  editingQueueId.value = item.id;
  editingQueueText.value = item.content;
  // 告诉父组件这一项正在编辑：它不能被自动发出，否则没改完的旧内容会先上线。
  emit('queue-edit-start', item.id);
}

function cancelQueueEdit() {
  editingQueueId.value = null;
  editingQueueText.value = '';
  // 编辑结束，队列可以继续了。
  emit('queue-edit-end');
}

function saveQueueEdit(item) {
  // 先提交新内容（queue-edit），再解除编辑态（queue-edit-end 内部会触发 drain），
  // 顺序反了会把旧内容发出去。
  emit('queue-edit', { id: item.id, content: editingQueueText.value.trim() });
  cancelQueueEdit();
}
const renameInput = ref(null);
const messagesContainer = ref(null);
const favoritesVisible = ref(false);
const openMenuId = ref(null);

const visibleFavorites = computed(() => props.favorites.filter(
  (favorite) => String(favorite.sessionId) === String(props.currentSessionId),
));

const hasPersistedSession = computed(() => props.currentSessionId
  && !String(props.currentSessionId).startsWith('draft-'));

function setRenameInput(element) {
  renameInput.value = element;
}

function submit() {
  const content = input.value.trim();
  if (!content) {
    return;
  }

  emit('send', content);
  input.value = '';
}

function handleKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) {
    return;
  }

  event.preventDefault();
  submit();
}

/** 距底部 80px 以内算「正在看最新」，超出就是在往上翻历史。 */
function isNearBottom() {
  const el = messagesContainer.value;
  if (!el) {
    return true;
  }
  return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
}

/**
 * 滚动到底部。
 *
 * force=true 用于用户自己发出的消息——那时他一定想看自己刚说的话。
 * 其余情况（AI 流式输出、历史消息加载）只在**滚动前**就已贴近底部时才跟随：
 * 用户正在翻看上面的对话，却被每个字都拽回底部，是最破坏阅读的体验。
 *
 * 判断必须放在 nextTick 之前。DOM 更新后 scrollHeight 会变大，拿新高度
 * 去比旧的 scrollTop，会算出「离底部很远」，导致本该跟随的时候不跟随。
 */
const showScrollDown = ref(false);
function onMessagesScroll() {
  const el = messagesContainer.value;
  if (!el) return;
  showScrollDown.value = el.scrollHeight - el.scrollTop - el.clientHeight > 120;
}
function scrollToBottom() {
  const el = messagesContainer.value;
  if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
}

function scrollMessagesToBottom(force = false) {
  const shouldFollow = force || isNearBottom();
  nextTick(() => {
    const el = messagesContainer.value;
    if (el && shouldFollow) {
      el.scrollTop = el.scrollHeight;
    }
  });
}

watch(
  () => [props.messages, props.pending],
  () => {
    const last = props.messages[props.messages.length - 1];
    // 自己发的必须跟；AI 的输出只在原本看底部时跟。
    scrollMessagesToBottom(Boolean(last && last.role === 'USER'));
  },
  { deep: true },
);

function startResize(event) {
  const startX = event.clientX;
  const startWidth = sessionWidth.value;

  const move = (moveEvent) => {
    sessionWidth.value = Math.min(420, Math.max(220, startWidth + moveEvent.clientX - startX));
  };

  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
}

function startRename(session) {
  renamingId.value = session.id;
  renameValue.value = session.name;
  nextTick(() => {
    renameInput.value?.focus();
    renameInput.value?.select();
  });
}

function saveRename(session) {
  const name = renameValue.value.trim();
  if (name) {
    emit('rename', session, name);
  }
  renamingId.value = null;
}

function toggleSessionMenu(sessionId) {
  openMenuId.value = openMenuId.value === sessionId ? null : sessionId;
}

function closeSessionMenuOnOutsideClick(event) {
  if (!event.target.closest('.session-actions')) {
    openMenuId.value = null;
  }
}

function selectSessionAction(action, session) {
  openMenuId.value = null;

  if (action === 'export-txt' || action === 'export-pdf') {
    emit('export', session, action === 'export-pdf' ? 'pdf' : 'txt');
    return;
  }

  if (action === 'pin') {
    emit('pin', session);
    return;
  }

  if (action === 'archive') {
    emit('archive', session);
    return;
  }

  startRename(session);
}
</script>

<template>
  <section
    class="content chat-layout"
    :class="{ 'disclaimer-open': props.disclaimerVisible }"
    :style="{ '--session-w': `${sessionWidth}px`, '--aside-w': asideOpen ? `${asideWidth}px` : '0px' }"
    @click="closeSessionMenuOnOutsideClick"
  >
    <div class="session-panel" :class="{ open: drawerOpen }">
      <div class="panel-head">
        <h2>我的会话</h2>
        <div class="panel-head-actions">
          <button
            class="primary small"
            :class="{ 'disclaimer-open': props.disclaimerVisible }"
            @click="emit('create'); emit('close-drawer')"
          >
            <Plus :size="16" />
            新建
          </button>
          <button
            class="icon mobile-close session-close"
            type="button"
            aria-label="收起会话列表"
            @click="emit('close-drawer')"
          >
            <X :size="17" />
          </button>
        </div>
      </div>
      <button
        class="text-button drawer-favorites"
        type="button"
        :aria-expanded="favoritesVisible"
        @click="favoritesVisible = !favoritesVisible; emit('load-favorites'); emit('close-drawer')"
      >
        查看当前会话收藏（{{ visibleFavorites.length }}）
      </button>
      <div v-if="!sessions.length" class="empty-state">暂无会话。</div>
      <div v-for="session in sessions" :key="session.id" class="session-row">
        <button class="session-item" @click="emit('open', session); emit('close-drawer')">
          <input
            v-if="renamingId === session.id"
            :ref="setRenameInput"
            v-model="renameValue"
            @click.stop
            @keydown.enter.prevent="saveRename(session)"
            @blur="saveRename(session)"
          />
          <strong
            v-else
            :class="{ 'session-title-scrollable': session.name && session.name.length > 16 }"
            @dblclick.stop="startRename(session)"
          >
            <Pin v-if="session.pinned" :size="13" class="session-pin" />
            {{ session.name }}
          </strong>
        </button>
        <div class="session-actions">
          <button
            class="icon session-menu-trigger"
            type="button"
            title="会话操作"
            :aria-expanded="openMenuId === session.id"
            aria-haspopup="menu"
            @click.stop="toggleSessionMenu(session.id)"
          >
            <MoreHorizontal :size="17" />
          </button>
          <div v-if="openMenuId === session.id" class="session-menu" role="menu">
            <button type="button" role="menuitem" @click="selectSessionAction('pin', session)">
              <Pin :size="14" />
              {{ session.pinned ? '取消置顶' : '置顶' }}
            </button>
            <button type="button" role="menuitem" @click="selectSessionAction('rename', session)">
              <Pencil :size="14" />
              重命名
            </button>
            <button type="button" role="menuitem" @click="selectSessionAction('archive', session)">
              <Archive :size="14" />
              归档
            </button>
            <button type="button" role="menuitem" @click="selectSessionAction('export-txt', session)">
              <FileDown :size="14" />
              导出 TXT
            </button>
            <button type="button" role="menuitem" @click="selectSessionAction('export-pdf', session)">
              <FileText :size="14" />
              导出 PDF
            </button>
          </div>
        </div>
      </div>
    </div>
    <div class="chat-divider" title="拖动调整宽度" @pointerdown="startResize"></div>
    <div class="chat-panel">
      <div class="thread-head">
        <div class="head-left">
          <h2>对话陪伴</h2>
          <span class="meta">
            {{ messages.length }} 条消息
            <i></i>
            <span>{{ modeLabel }}</span>
          </span>
        </div>
        <div class="head-actions">
          <button
            class="primary small"
            type="button"
            style="background:#E4EFE9;color:#2F6B58;border:1px solid #C9DDD3;box-shadow:none"
            @click="emit('create')"
          >
            <Plus :size="14" />
            新建对话
          </button>
        </div>
      </div>
      <div v-if="crisisTip && hotlines.length" class="crisis-banner">
        <ShieldAlert :size="16" />
        <div>
          <strong>需要时可以拨打心理援助热线</strong>
          <p>{{ hotlines.join('　') }}</p>
        </div>
      </div>
      <div ref="messagesContainer" class="messages" @scroll.passive="onMessagesScroll">
        <template v-for="(message, index) in messages" :key="index">
        <div
          v-if="!(message.role === 'ASSISTANT' && !message.content)"
          class="message"
          :class="message.role.toLowerCase()"
        >
          <div v-if="message.role === 'ASSISTANT'" class="ai-mark">
            <img
              v-if="assistant.avatarUrl && !assistantAvatarFailed"
              class="ai-mark-avatar"
              :src="apiUrl(assistant.avatarUrl)"
              alt=""
              @error="assistantAvatarFailed = true"
            />
            <span v-else class="ai-mark-badge"><Sparkles :size="11" /></span>
            <span class="ai-mark-name">{{ assistant.name || '心岛' }}</span>
          </div>
          <div class="bubble">{{ message.content }}</div>
          <div
            v-if="message.role === 'ASSISTANT' && message.id"
            class="msg-actions"
          >
            <button
              class="msg-icon-btn"
              type="button"
              :title="copyDoneId === message.id ? '已复制' : '复制回复'"
              @click="copyMessage(message)"
            >
              <Check v-if="copyDoneId === message.id" :size="14" />
              <Copy v-else :size="14" />
            </button>
            <button
              class="msg-icon-btn"
              :class="{ on: message.favorite }"
              type="button"
              :title="message.favorite ? '已收藏' : '收藏'"
              @click="emit('favorite', message)"
            >
              <Bookmark :size="14" />
            </button>
          </div>
          </div>
          </template>
        <div v-if="pending" class="message assistant pending-message">
          <div class="ai-mark">
            <img
              v-if="assistant.avatarUrl && !assistantAvatarFailed"
              class="ai-mark-avatar"
              :src="apiUrl(assistant.avatarUrl)"
              alt=""
              @error="assistantAvatarFailed = true"
            />
            <span v-else class="ai-mark-badge"><Sparkles :size="11" /></span>
            <span class="ai-mark-name">{{ assistant.name || '心岛' }}</span>
          </div>
          <div class="bubble">正在思考…</div>
        </div>
        <div v-if="!messages.length && !pending" class="empty-state">
          选择或新建一个会话后开始表达。
        </div>
      </div>
      <div v-if="queue.length" class="message-queue">
        <p class="queue-title">
          排队中 {{ queue.length }} 条 · 这一轮回复结束后依次发送
        </p>
        <div v-for="(item, index) in queue" :key="item.id" class="queue-item">
          <template v-if="editingQueueId === item.id">
            <textarea
              v-model="editingQueueText"
              class="queue-edit-input"
              rows="2"
              @keydown.esc="cancelQueueEdit"
            />
            <div class="queue-item-actions">
              <button class="text-button" type="button" @click="saveQueueEdit(item)">保存</button>
              <button class="text-button" type="button" @click="cancelQueueEdit">取消</button>
            </div>
          </template>
          <template v-else>
            <span class="queue-index">{{ index + 1 }}</span>
            <p class="queue-content">{{ item.content }}</p>
            <div class="queue-item-actions">
              <button class="text-button" type="button" @click="startQueueEdit(item)">编辑</button>
              <button
                class="text-button danger-button"
                type="button"
                @click="emit('queue-remove', item.id)"
              >
                删除
              </button>
            </div>
          </template>
        </div>
      </div>
      <button
        v-if="showScrollDown"
        class="scroll-down"
        type="button"
        title="回到底部"
        @click="scrollToBottom"
      >
        <ArrowDown :size="16" />
      </button>
      <form class="composer" @submit.prevent="submit">
        <textarea
          v-model="input"
          :disabled="!currentSessionId"
          placeholder="写下此刻的想法..."
          rows="2"
          @keydown="handleKeydown"
        />
        <button class="send" :disabled="!input.trim() || !currentSessionId" title="发送">
          <Send :size="18" />
        </button>
      </form>
      <p class="composer-note">AI 仅提供心理陪伴与科普，不进行医学诊断。</p>
    </div>

    <aside
      class="session-aside"
      :class="{ open: asideOpen }"
      :style="{ '--aside-w': `${asideWidth}px` }"
      aria-label="会话信息"
    >
      <div
        class="aside-divider"
        title="拖动调整宽度"
        @pointerdown.prevent="startAsideResize"
      ></div>
      <div class="aside-inner">
        <div class="aside-head">
          <span class="eyebrow">SESSION</span>
          <button class="icon" type="button" aria-label="收起会话信息" @click="asideOpen = false">
            <X :size="16" />
          </button>
        </div>

        <div class="aside-block">
          <div class="aside-title">本次会话</div>
          <div class="stat-row">
            <div class="stat"><b>{{ messages.length }}</b><small>条消息</small></div>
            <div class="stat"><b>{{ visibleFavorites.length }}</b><small>条收藏</small></div>
            <div class="stat"><b>{{ modeLabel }}</b><small>当前模式</small></div>
          </div>
        </div>

        <div v-if="hotlines.length" class="aside-block">
          <div class="aside-title">需要立刻帮助</div>
          <div class="help-card">
            <b>如果你现在很难受</b>
            <p>{{ hotlines.join('　') }}</p>
          </div>
        </div>

        <div class="aside-block">
          <div class="aside-title">可以从这些开始</div>
          <button
            v-for="topic in TOPICS"
            :key="topic"
            class="topic"
            type="button"
            :disabled="!currentSessionId"
            @click="sendTopic(topic)"
          >
            {{ topic }}
          </button>
        </div>
        <div class="aside-block">
          <div class="aside-title">会话设置</div>
          <button
            class="topic"
            type="button"
            :disabled="!hasPersistedSession"
            @click="emit('mode', mode === 'COMPANION' ? 'ANALYTICAL' : 'COMPANION')"
          >
            切换为{{ mode === 'COMPANION' ? '理性分析' : '温柔陪伴' }}
          </button>
          <button
            class="topic"
            type="button"
            :aria-expanded="favoritesVisible"
            @click="favoritesVisible = !favoritesVisible; emit('load-favorites')"
          >
            查看当前会话收藏（{{ visibleFavorites.length }}）
          </button>
          <button
            class="topic"
            type="button"
            :disabled="!hasPersistedSession"
            @click="emit('clear', currentSessionId)"
          >
            清空上下文
          </button>
        </div>

        <div class="aside-block" style="margin-top:auto">
          <button class="btn btn-ghost" style="width:100%;justify-content:center">导出这段对话</button>
        </div>
      </div>
    </aside>

    <Transition name="annc">
    <div
      v-if="favoritesVisible"
      class="modal-backdrop"
      @click.self="favoritesVisible = false"
    >
      <div
        class="favorites-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="favorites-modal-title"
      >
        <div class="favorites-modal-head">
          <div>
            <span class="eyebrow">FAVORITES</span>
            <h2 id="favorites-modal-title">当前会话收藏</h2>
          </div>
          <button
            class="icon"
            type="button"
            aria-label="关闭当前会话收藏"
            title="关闭"
            @click="favoritesVisible = false"
          >
            <X :size="19" />
          </button>
        </div>
        <p class="favorites-modal-meta">共 {{ visibleFavorites.length }} 条收藏</p>
        <div v-if="!visibleFavorites.length" class="empty-state">当前会话暂无收藏。</div>
        <div v-else class="favorites-modal-list">
          <article v-for="favorite in visibleFavorites" :key="favorite.id" class="favorite-item">
            <span>{{ favorite.content }}</span>
            <button
              class="text-button"
              type="button"
              @click="emit('favorite', { ...favorite, favorite: true })"
            >
              取消收藏
            </button>
          </article>
        </div>
      </div>
    </div>
    </Transition>
  </section>
</template>
