<script setup>
import { Archive, Bell, ChevronDown, FileDown, FileText, MoreHorizontal, Pencil, Pin, Plus, ShieldCheck, Sparkles, X } from 'lucide-vue-next';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { NAV_GROUPS, NAV_ITEMS } from '../navigation';

const props = defineProps({
  active: { type: String, required: true },
  adminSection: { type: String, default: 'overview' },
  relaxSection: { type: String, default: 'breathe' },
  extrasSection: { type: String, default: 'compare' },
  open: { type: Boolean, default: false },
  isAdmin: { type: Boolean, default: false },
  /* 会话列表并入侧栏：与聊天页共用一个侧栏，不再单独占一列 */
  sessions: { type: Array, default: () => [] },
  currentSessionId: { type: [Number, String], default: null },
  profile: { type: Object, default: null },
  avatar: { type: String, default: '' },
  bellUnreadCount: { type: Number, default: 0 },
  /** 新建后未发首条的草稿态：高亮「新建对话」 */
  isDraft: { type: Boolean, default: false },
});

const emit = defineEmits([
  'select',
  'select-admin',
  'select-relax',
  'select-extras',
  'close',
  'logout',
  'open-session',
  'create-session',
  'session-action',
  'go',
  'open-notifications',
]);

/** 各分组当前选中的子项，供子项 button 判 active。 */
const currentSections = computed(() => ({
  relax: props.relaxSection,
  extras: props.extrasSection,
  admin: props.adminSection,
}));

/** 按权限过滤后的分组（管理后台仅管理员可见）。 */
const groups = computed(() => NAV_GROUPS.filter((group) => !group.adminOnly || props.isAdmin));

/** 各分组的展开状态。 */
const expanded = ref(Object.fromEntries(
  NAV_GROUPS.map((group) => [group.key, props.active === group.key]),
));

/** 头像地址有值但图片加载失败（404/坏链）时回退成昵称首字，避免露出浏览器裂图 */
const avatarFailed = ref(false);
watch(() => props.avatar, () => { avatarFailed.value = false; });

watch(() => props.active, (value) => {
  NAV_GROUPS.forEach((group) => {
    if (value !== group.key) {
      expanded.value[group.key] = false;
    }
  });
});

const navItems = NAV_ITEMS.filter((item) => item.key !== 'chat');

const openMenuId = ref(null);
const userMenuOpen = ref(false);
function go(module) {
  userMenuOpen.value = false;
  emit('go', module);
}

/** 侧栏宽度拖拽：200–320，写回 :root 变量 */
function startSidebarResize(event) {
  const startX = event.clientX;
  const root = document.documentElement;
  const startW = parseFloat(getComputedStyle(root).getPropertyValue('--mh-sidebar-w')) || 248;
  document.body.classList.add('resizing-sidebar');

  const move = (e) => {
    const w = Math.min(320, Math.max(200, startW + e.clientX - startX));
    root.style.setProperty('--mh-sidebar-w', w + 'px');
  };
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    document.body.classList.remove('resizing-sidebar');
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
}
const renamingId = ref(null);
const renameValue = ref('');

/** 菜单用 fixed 定位（不受侧栏 overflow 裁剪）；下方空间不足时向上展开 */
const menuPos = ref({ left: 0, top: 0 });
const MENU_H = 176;
const MENU_W = 140;

function toggleMenu(id, event) {
  if (openMenuId.value === id) {
    openMenuId.value = null;
    return;
  }
  const rect = event.currentTarget.getBoundingClientRect();
  let top = rect.bottom + 2;
  if (top + MENU_H > window.innerHeight - 8) {
    top = rect.top - MENU_H - 2;          // 向上展开
  }
  if (top < 8) top = 8;
  let left = rect.right - MENU_W;
  if (left < 8) left = 8;
  openMenuId.value = id;
  menuPos.value = { left: Math.round(left), top: Math.round(top) };
}
function act(kind, session) {
  openMenuId.value = null;
  if (kind === 'rename') {
    renamingId.value = session.id;
    renameValue.value = session.name;
    return;
  }
  emit('session-action', { action: kind, session });
}
function saveRename(session) {
  const name = (renameValue.value || '').trim();
  renamingId.value = null;
  if (name && name !== session.name) {
    emit('session-action', { action: 'rename', session, name });
  }
}

function onDocClick(event) {
  // 菜单按钮/菜单项都有 .stop，能走到这里的都是「菜单以外」的点击：一律关闭
  if (!event.target.closest('.sidebar-user-wrap')) {
    userMenuOpen.value = false;
  }
  openMenuId.value = null;
}
onMounted(() => document.addEventListener('click', onDocClick));
onBeforeUnmount(() => document.removeEventListener('click', onDocClick));

function toggleGroup(key) {
  expanded.value[key] = !expanded.value[key];
}
</script>

<template>
  <aside class="sidebar" :class="{ open }">
    <div class="brand">
      <div class="brand-mark">
        <Sparkles :size="18" />
      </div>
      <div>
        <strong>心岛</strong>
        <small>MINDHARBOR</small>
      </div>
      <button class="icon mobile-close" @click="emit('close')">
        <X :size="18" />
      </button>
    </div>
    <nav>
      <button :class="{ active: isDraft }" type="button" @click="emit('create-session')">
        <Plus :size="18" />
        新建对话
      </button>
      <button
        v-for="item in navItems"
        :key="item.key"
        :class="{ active: active === item.key }"
        type="button"
        @click="emit('select', item.key)"
      >
        <component :is="item.icon" :size="18" />
        {{ item.label }}
      </button>

      <template v-for="group in groups" :key="group.key">
        <button
          class="sidebar-nav-toggle"
          :class="{ active: active === group.key }"
          :aria-expanded="expanded[group.key]"
          @click="toggleGroup(group.key)"
        >
          <component :is="group.icon" :size="18" />
          <span>{{ group.label }}</span>
          <ChevronDown
            class="sidebar-nav-caret"
            :class="{ expanded: expanded[group.key] }"
            :size="15"
          />
        </button>
        <div v-if="expanded[group.key]" class="sidebar-subnav">
          <button
            v-for="section in group.sections"
            :key="section.key"
            :class="{ active: active === group.key && currentSections[group.key] === section.key }"
            @click="emit(group.event, section.key)"
          >
            <component :is="section.icon" :size="16" />
            {{ section.label }}
          </button>
        </div>
      </template>
    </nav>

    <!-- 最近对话：只在聊天页出现，与图一致（会话历史属于侧栏，不单独占一列） -->
    <div class="sidebar-convs">
      <div class="sidebar-convs-head">
        <span>最近对话</span>
        <button class="icon" type="button" title="新建对话" @click="emit('create-session')">
          <Plus :size="14" />
        </button>
      </div>
      <div class="sidebar-conv-list">
        <div
          v-for="session in sessions"
          :key="session.id"
          class="sidebar-conv-row"
          :class="{ on: String(session.id) === String(currentSessionId) }"
        >
          <input
            v-if="renamingId === session.id"
            v-model="renameValue"
            class="sidebar-conv-input"
            @click.stop
            @keydown.enter.prevent="saveRename(session)"
            @blur="saveRename(session)"
          />
          <button
            v-else
            class="sidebar-conv"
            type="button"
            @click="emit('open-session', session)"
          >
            <Pin v-if="session.pinned" :size="12" class="sidebar-conv-pin" />
            <span>{{ session.name }}</span>
          </button>
          <button
            class="sidebar-conv-more"
            type="button"
            title="会话操作"
            @click.stop="toggleMenu(session.id, $event)"
          >
            <MoreHorizontal :size="15" />
          </button>
          <div v-if="openMenuId === session.id" class="sidebar-conv-menu" :style="{ left: menuPos.left + 'px', top: menuPos.top + 'px' }">
            <button type="button" @click.stop="act('pin', session)">
              <Pin :size="13" />
              {{ session.pinned ? '取消置顶' : '置顶' }}
            </button>
            <button type="button" @click.stop="act('rename', session)">
              <Pencil :size="13" />
              重命名
            </button>
            <button type="button" @click.stop="act('archive', session)">
              <Archive :size="13" />
              归档
            </button>
            <button type="button" @click.stop="act('export-txt', session)">
              <FileDown :size="13" />
              导出 TXT
            </button>
            <button type="button" @click.stop="act('export-pdf', session)">
              <FileText :size="13" />
              导出 PDF
            </button>
          </div>
        </div>
        <div v-if="!sessions.length" class="sidebar-conv-empty">还没有对话</div>
      </div>
    </div>

    <div class="sidebar-user-wrap">
      <div v-if="userMenuOpen" class="sidebar-user-menu">
        <button type="button" @click="go('profile')">个人中心</button>
        <button type="button" @click="go('settings')">设置</button>
      </div>
      <div class="sidebar-user-row">
        <button
          class="sidebar-user"
          type="button"
          :aria-expanded="userMenuOpen"
          @click="userMenuOpen = !userMenuOpen"
        >
          <img v-if="avatar && !avatarFailed" class="sidebar-user-avatar" :src="avatar" alt="" @error="avatarFailed = true" />
          <span v-else class="sidebar-user-avatar">{{ profile?.nickname?.slice(0, 1) || 'U' }}</span>
          <div class="sidebar-user-meta">
            <b>{{ profile?.nickname || '未登录' }}</b>
            <small>心理健康助手</small>
          </div>
        </button>
        <button
          class="sidebar-bell"
          type="button"
          title="消息中心"
          @click.stop="emit('open-notifications')"
        >
          <Bell :size="17" />
          <span v-if="bellUnreadCount" class="sidebar-bell-badge">
            {{ bellUnreadCount > 99 ? '99+' : bellUnreadCount }}
          </span>
        </button>
      </div>
    </div>

    <div
      class="sidebar-resizer"
      title="拖动调整侧栏宽度"
      @pointerdown.prevent="startSidebarResize"
    ></div>
  </aside>
</template>
