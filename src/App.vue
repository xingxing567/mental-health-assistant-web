<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Bell, Menu, MessagesSquare, PanelRight, Plus, Settings, UserRound, X } from 'lucide-vue-next';
import AppSidebar from './components/AppSidebar.vue';
import ArticleView from './components/ArticleView.vue';
import AssessmentView from './components/AssessmentView.vue';
import ChatView from './components/ChatView.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import DisclaimerModal from './components/DisclaimerModal.vue';
import ExtrasView from './components/ExtrasView.vue';
import GentleReminder from './components/GentleReminder.vue';
import ProfileView from './components/ProfileView.vue';
import RelaxView from './components/RelaxView.vue';
import SettingsView from './components/SettingsView.vue';
import LoginView from './components/LoginView.vue';
import AdminView from './components/AdminView.vue';
import DiaryView from './components/DiaryView.vue';
import { apiUrl } from './api/client';
import {
  announcementApi,
  articleApi,
  assessmentApi,
  chatApi,
  diaryApi,
  feedbackApi,
  notificationApi,
  settingsApi,
  streamChat,
  systemApi,
  userApi,
} from './api/modules';
import { formatDateTime } from './utils/dateTime';
import { NAV_GROUPS, defaultSections, sectionKeys } from './navigation';

const active = ref('chat');
const adminSection = ref(null);
/** 管理后台实例：离开文章区前通过它检查有没有未保存的内容。 */
const adminViewRef = ref(null);
const mobileOpen = ref(false);
const sessionDrawerOpen = ref(false);
const profileMenuOpen = ref(false);
const announcementModalOpen = ref(false);
const selectedAnnouncement = ref(null);
const selectedNotification = ref(null);
const announcementReadIds = ref(new Set());
let announcementPollingId;
const disclaimerVisible = ref(false);
const sessions = ref([]);
const chatViewRef = ref(null);
const archivedSessions = ref([]);
const archivedSessionsVisible = ref(false);
const archivedSessionsLoading = ref(false);
const messages = ref([]);
const favorites = ref([]);
const pendingSessions = ref(new Set());

/**
 * AI 回复期间用户继续发的消息，等这一轮结束再依次处理。
 *
 * 不并发发请求的原因：后端 stream() 里用户消息立即落库、AI 回复要等流结束才 insert，
 * 所以第二条请求查历史时看不到第一条的回复，会答得接不上甚至自相矛盾。
 */
const sendQueue = ref([]);

/** 队列上限，防狂按回车堆出几十条。 */
const MAX_QUEUE = 3;

/**
 * 正在被编辑的队列项 id。
 *
 * 编辑期间这一项不能被自动发出——否则前一条回复刚结束，用户还没改完，
 * 半成品就被送上去了（WorkBuddy 文档里的原话是「编辑期间不会自动发送旧内容」）。
 */
const editingQueueId = ref(null);
const scales = ref([]);
const assessmentHistory = ref([]);
/** 日记列表的时间范围：预设值 + 实际查询用的起止日期（自定义时用户填） */
const diaryPreset = ref('LAST_7');
const diaryStart = ref('');
const diaryEnd = ref('');
const diaryEntries = ref([]);
const diaryPage = ref(0);
const diaryTotalPages = ref(0);
const diaryTotal = ref(0);
const diaryLoading = ref(false);
const DIARY_PAGE_SIZE = 10;
/** 日记子组件实例：保存成功后调它的 clearDraft 清空草稿，失败则保留。 */
const diaryViewRef = ref(null);
const emotionTrend = ref([]);
const announcements = ref([]);
const articles = ref([]);
const profile = ref(null);
/** 顶栏头像坏链兜底：加载失败回退昵称首字 */
const headerAvatarFailed = ref(false);
watch(() => profile.value?.avatarUrl, () => { headerAvatarFailed.value = false; });
const avatarUploading = ref(false);
const selectedScale = ref(null);
const report = ref(null);
const selectedArticle = ref(null);
const currentSessionId = ref(null);
const chatMode = ref('COMPANION');
const assessmentAnalysisLoading = ref(false);
const diaryAnalysis = ref('');
const diaryAnalysisLoading = ref(false);
/** 弹窗显隐与内容分离：关闭只隐藏，不清内容，下次点「AI 分析」直接复用库里结果。 */
const diaryAnalysisOpen = ref(false);
/** 当前正在看/重算的日记，供弹窗里的「重新分析」使用。 */
const analyzingDiary = ref(null);
const loading = ref(false);
const error = ref('');
const toast = ref('');
const pendingConfirm = ref(null);
const confirmBusy = ref(false);
const authenticated = ref(true);
const authChecking = ref(true);
const ANNOUNCEMENT_VISIBLE_DAYS = 10;
const BELL_POLL_INTERVAL = 60000;
const NOTIFICATION_PAGE_SIZE = 10;

const relaxSection = ref('breathe');
const extrasSection = ref('compare');
const userSettings = ref(null);
const systemPolicy = ref(null);
const pendingSensitive = ref(null);
const exporting = ref(false);
const riskTriggered = ref(false);
const notifications = ref([]);
const unreadNotificationCount = ref(0);
const notificationTab = ref('announcement');
const notificationLoading = ref(false);
const notificationPage = ref(0);
const notificationTotalPages = ref(0);
const settingsSaving = ref(false);
const settingsMessage = ref('');
const settingsMessageError = ref(false);
/** 自动保存队列：保存中又改了选项时只保留最新一份表单，避免并发写互相覆盖与旧响应回填闪烁。 */
let settingsSavePending = null;
let settingsMessageTimer = null;

/** 流式输出的节流间隔（毫秒），FAST 为 0 表示直接显示。 */
const STREAM_INTERVAL = {
  SLOW: 120,
  NORMAL: 50,
  FAST: 0,
};

const unreadAnnouncementCount = computed(() => announcements.value
  .filter((announcement) => !announcementReadIds.value.has(String(announcement.id)))
  .length);

const bellUnreadCount = computed(() => unreadAnnouncementCount.value + unreadNotificationCount.value);

/** 危机干预提示：用户开关打开，或本次对话触发过高危提示时展示。 */
const showCrisisTip = computed(() => riskTriggered.value || Boolean(userSettings.value?.crisisTip));

const hotlines = computed(() => systemPolicy.value?.hotlines || []);

function handleAuthExpired() {
  authenticated.value = false;
  authChecking.value = false;
  profile.value = null;
  sessions.value = [];
  messages.value = [];
  announcementModalOpen.value = false;
}

async function onSidebarCreateSession() {
  selectModule('chat');
  await createSession();
}

async function onSidebarOpenSession(session) {
  selectModule('chat');
  await openSession(session);
}

function onSidebarSessionAction(payload) {
  const { action, session } = payload;
  if (action === 'pin') togglePinSession(session);
  else if (action === 'archive') {
    askConfirm({
      title: '归档对话',
      message: `「${session.name}」将移入已归档列表，之后可在设置的「归档会话」中恢复或永久删除。`,
      confirmText: '归档',
      action: () => archiveSession(session),
    });
  }
  else if (action === 'rename') renameSession(session, payload.name);
  else if (action === 'export-txt') exportSession(session, 'txt');
  else if (action === 'export-pdf') exportSession(session, 'pdf');
}

const subtitles = {
  diary: '留下一点时间，记录此刻的自己。',
  assessment: '用几分钟记录近期状态，结果仅用于自我觉察。',
  articles: '从可靠的科普内容开始，慢慢了解自己的情绪和状态。',
};

/** 新建后还没发第一条消息的草稿态：仅在聊天页高亮，切走其他界面即熄灭 */
const isNewDraft = computed(() => active.value === 'chat' && String(currentSessionId.value || '').startsWith('draft-'));

/** 助手形象：从用户偏好派生，未设置回退「心岛」；传给聊天页渲染 */
const assistantProfile = computed(() => ({
  name: userSettings.value?.assistantName || '心岛',
  avatarUrl: userSettings.value?.assistantAvatar || '',
}));

const assistantSaving = ref(false);

/** 保存助手昵称（空串 = 清除回默认）；返回 VO 原子更新偏好，不做二次 GET */
async function saveAssistantProfile(name) {
  assistantSaving.value = true;
  try {
    userSettings.value = await settingsApi.update({ assistantName: name });
    notify(name ? '助手形象已保存' : '助手形象已恢复默认');
  } catch (requestError) {
    notify(requestError.message || '助手形象保存失败');
  } finally {
    assistantSaving.value = false;
  }
}

/** 上传/更换助手头像；返回 VO 原子更新偏好 */
async function uploadAssistantAvatar(file) {
  assistantSaving.value = true;
  try {
    userSettings.value = await settingsApi.uploadAssistantAvatar(file);
    notify('助手头像已更新');
  } catch (requestError) {
    notify(requestError.message || '助手头像上传失败');
  } finally {
    assistantSaving.value = false;
  }
}

/** 清除助手头像（后端同路径删除旧文件） */
async function clearAssistantAvatar() {
  assistantSaving.value = true;
  try {
    userSettings.value = await settingsApi.update({ assistantAvatar: '' });
    notify('助手头像已清除');
  } catch (requestError) {
    notify(requestError.message || '助手头像清除失败');
  } finally {
    assistantSaving.value = false;
  }
}

const currentSessionName = computed(() => {
  const s = sessions.value.find((x) => String(x.id) === String(currentSessionId.value));
  return s?.name || '新对话';
});

const titles = {
  chat: '对话陪伴',
  assessment: '心理测评',
  articles: '心理科普',
  diary: '情绪日记',
  relax: '放松小工具',
  extras: '拓展功能',
  profile: '个人中心',
  settings: '设置',
  admin: '管理后台',
};

const sectionDefaults = defaultSections();

const routeDefinitions = {
  '/chat': { active: 'chat' },
  '/assessment': { active: 'assessment' },
  '/articles': { active: 'articles' },
  '/diary': { active: 'diary' },
  '/relax': { active: 'relax', section: sectionDefaults.relax },
  '/extras': { active: 'extras', section: sectionDefaults.extras },
  '/profile': { active: 'profile' },
  '/settings': { active: 'settings' },
  '/admin': { active: 'admin', section: sectionDefaults.admin },
};

function navigate(path) {
  if (window.location.pathname !== path) {
    window.history.pushState({}, '', path);
  }
}

/** 把子项写回对应分组的 ref —— 三个分组各自持有独立状态。 */
function setSection(groupKey, section) {
  if (groupKey === 'relax') {
    relaxSection.value = section;
  } else if (groupKey === 'extras') {
    extrasSection.value = section;
  } else if (groupKey === 'admin') {
    adminSection.value = section;
  }
}

function applyLocation() {
  const path = window.location.pathname.toLowerCase();

  // 分组子路径（/relax/xxx、/extras/xxx、/admin/xxx）的合法子项从导航配置派生，
  // 不再手抄白名单 —— 曾因侧栏与白名单两处不同步，导致刷新时静默回落到聊天页。
  for (const group of NAV_GROUPS) {
    const match = path.match(new RegExp(`^/${group.key}/(.+)$`));
    if (match && sectionKeys(group.key).includes(match[1])) {
      active.value = group.key;
      setSection(group.key, match[1]);
      return;
    }
  }

  const definition = routeDefinitions[path] || routeDefinitions['/chat'];
  active.value = definition.active;
  if (definition.section) {
    setSection(definition.active, definition.section);
  }
  if (!routeDefinitions[path]) {
    window.history.replaceState({}, '', '/chat');
  }
}

function notify(message, duration = 1800) {
  toast.value = message;
  window.setTimeout(() => {
    toast.value = '';
  }, duration);
}

/** 打开二次确认弹窗，用户确认后再执行不可恢复的操作。 */
function askConfirm(options) {
  pendingConfirm.value = {
    title: options.title,
    message: options.message,
    confirmText: options.confirmText || '确认',
    action: options.action,
    danger: Boolean(options.danger),
  };
}

function cancelConfirm() {
  if (confirmBusy.value) {
    return;
  }
  pendingConfirm.value = null;
}

async function runConfirmedAction() {
  if (!pendingConfirm.value || confirmBusy.value) {
    return;
  }

  const { action } = pendingConfirm.value;
  confirmBusy.value = true;
  try {
    await action();
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    confirmBusy.value = false;
    pendingConfirm.value = null;
  }
}

function isRecentAnnouncement(announcement) {
  if (!announcement?.createdAt) {
    return false;
  }

  const createdAt = new Date(announcement.createdAt);

  if (Number.isNaN(createdAt.getTime())) {
    return false;
  }

  const visibleSince = Date.now() - ANNOUNCEMENT_VISIBLE_DAYS * 24 * 60 * 60 * 1000;
  return createdAt.getTime() >= visibleSince;
}

function acknowledgeDisclaimer() {
  disclaimerVisible.value = false;
}

function handleLoginSuccess(result) {
  authenticated.value = true;
  authChecking.value = true;
  disclaimerVisible.value = true;
  loadData();
  if (result?.user?.deletionCancelled) {
    // 冷静期内重新登录会自动取消注销：登录接口在 user 里带回本次取消标记
    window.setTimeout(() => notify('已取消注销申请，账号已恢复正常', 3200), 380);
  }
}

/**
 * 从文章编辑区离开时的保护：有未保存内容就先弹项目自己的确认框。
 * 返回 true 表示已拦下，调用方直接 return，等用户确认后再执行 onLeave。
 *
 * 拦截必须放在这里：active / adminSection 是父组件的状态，子组件既拦不住切换，
 * 也无法把已经变了的 section 回退回去。
 */
function guardLeaveArticles(onLeave) {
  if (active.value !== 'admin' || adminSection.value !== 'articles') {
    return false;
  }
  if (!adminViewRef.value?.hasUnsavedArticle?.()) {
    return false;
  }
  askConfirm({
    title: '离开文章编辑',
    message: '当前文章还没有保存为草稿，离开后内容会丢失。',
    confirmText: '确定离开',
    action: () => {
      adminViewRef.value?.discardArticleDraft?.();
      onLeave();
    },
  });
  return true;
}

function selectModule(module) {
  // 进管理后台不算离开；切到其它模块才需要检查文章区有没有残稿
  if (module !== 'admin' && guardLeaveArticles(() => doSelectModule(module))) {
    return;
  }
  doSelectModule(module);
}

function doSelectModule(module) {
  active.value = module;
  const moduleRoutes = {
    chat: '/chat',
    assessment: '/assessment',
    articles: '/articles',
    diary: '/diary',
    relax: '/relax',
    extras: '/extras',
    profile: '/profile',
    settings: '/settings',
    admin: '/admin',
  };
  navigate(moduleRoutes[module] || '/chat');
  mobileOpen.value = false;
  sessionDrawerOpen.value = false;
  profileMenuOpen.value = false;
  announcementModalOpen.value = false;
  if (module !== 'settings') {
    archivedSessionsVisible.value = false;
  }
}

/* 手机上导航栏与会话面板都是左滑抽屉，同开会叠在一起，所以互斥 */
function openSidebar() {
  sessionDrawerOpen.value = false;
  mobileOpen.value = true;
}

function openSessionDrawer() {
  mobileOpen.value = false;
  sessionDrawerOpen.value = true;
}

/* 点抽屉外的空白（遮罩）收起，两个抽屉一起关 */
function closeDrawers() {
  mobileOpen.value = false;
  sessionDrawerOpen.value = false;
}

function selectAdminSection(section) {
  // 只在「从文章区切到别的子模块」时拦；点回文章区本身不算离开
  if (section !== 'articles' && guardLeaveArticles(() => doSelectAdminSection(section))) {
    return;
  }
  doSelectAdminSection(section);
}

function doSelectAdminSection(section) {
  active.value = 'admin';
  adminSection.value = section;
  navigate(`/admin/${section}`);
  mobileOpen.value = false;
  profileMenuOpen.value = false;
  announcementModalOpen.value = false;
}

function selectRelaxSection(section) {
  if (guardLeaveArticles(() => doSelectRelaxSection(section))) {
    return;
  }
  doSelectRelaxSection(section);
}

function doSelectRelaxSection(section) {
  active.value = 'relax';
  relaxSection.value = section;
  navigate(`/relax/${section}`);
  mobileOpen.value = false;
  profileMenuOpen.value = false;
  announcementModalOpen.value = false;
}

function selectExtrasSection(section) {
  if (guardLeaveArticles(() => doSelectExtrasSection(section))) {
    return;
  }
  doSelectExtrasSection(section);
}

function doSelectExtrasSection(section) {
  active.value = 'extras';
  extrasSection.value = section;
  navigate(`/extras/${section}`);
  mobileOpen.value = false;
  profileMenuOpen.value = false;
  announcementModalOpen.value = false;
}

function toggleProfileMenu() {
  profileMenuOpen.value = !profileMenuOpen.value;
  announcementModalOpen.value = false;
}

function announcementReadStorageKey() {
  return `mh-read-announcements-${profile.value?.id || 'anonymous'}`;
}

function loadReadAnnouncementIds() {
  try {
    const storedIds = JSON.parse(localStorage.getItem(announcementReadStorageKey()) || '[]');
    announcementReadIds.value = new Set(Array.isArray(storedIds) ? storedIds.map(String) : []);
  } catch {
    announcementReadIds.value = new Set();
  }
}

function persistReadAnnouncementIds() {
  localStorage.setItem(
    announcementReadStorageKey(),
    JSON.stringify([...announcementReadIds.value]),
  );
}

function markAnnouncementsRead() {
  const nextReadIds = new Set(announcementReadIds.value);
  announcements.value.forEach((announcement) => nextReadIds.add(String(announcement.id)));
  announcementReadIds.value = nextReadIds;
  persistReadAnnouncementIds();
}

function markAnnouncementRead(announcement) {
  const nextReadIds = new Set(announcementReadIds.value);
  nextReadIds.add(String(announcement.id));
  announcementReadIds.value = nextReadIds;
  persistReadAnnouncementIds();
}

function toggleAnnouncementModal() {
  announcementModalOpen.value = !announcementModalOpen.value;
  profileMenuOpen.value = false;

  if (announcementModalOpen.value) {
    notificationTab.value = 'announcement';
    refreshAnnouncements();
    refreshUnreadNotificationCount();
  }
}

function closeAnnouncementModal() {
  announcementModalOpen.value = false;
  selectedAnnouncement.value = null;
  selectedNotification.value = null;
}

function openAnnouncementDetail(announcement) {
  markAnnouncementRead(announcement);
  selectedAnnouncement.value = announcement;
}

function closeAnnouncementDetail() {
  selectedAnnouncement.value = null;
}

function handleAnnouncementCardKeydown(event, announcement) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    openAnnouncementDetail(announcement);
  }
}

function selectProfileMenu(module) {
  if (guardLeaveArticles(() => doSelectProfileMenu(module))) {
    return;
  }
  doSelectProfileMenu(module);
}

function doSelectProfileMenu(module) {
  active.value = module;
  navigate(module === 'settings' ? '/settings' : '/profile');
  profileMenuOpen.value = false;
  if (module === 'settings') {
    archivedSessionsVisible.value = false;
  }
}

function closeProfileMenu(event) {
  if (!event.target.closest('.profile-menu-wrap')) {
    profileMenuOpen.value = false;
  }
}

function handleAnnouncementKeydown(event) {
  if (event.key !== 'Escape') {
    return;
  }

  if (selectedAnnouncement.value) {
    closeAnnouncementDetail();
  } else if (announcementModalOpen.value) {
    closeAnnouncementModal();
  }
}

async function refreshAnnouncements() {
  if (!authenticated.value || !profile.value) {
    return;
  }

  try {
    const announcementData = await announcementApi.list();
    announcements.value = (announcementData || []).filter(isRecentAnnouncement);
  } catch {
    // 后台轮询失败不打断用户当前页面，下一次轮询会继续尝试。
  }
}

async function loadData() {
  if (!authenticated.value) {
    return;
  }

  loading.value = true;
  error.value = '';

  try {
    const [
      sessionData,
      scaleData,
      articleData,
      userData,
      historyData,
      announcementData,
      favoriteData,
      settingsData,
      policyData,
      unreadData,
    ] = await Promise.all([
      chatApi.list(),
      assessmentApi.scales(),
      articleApi.list(),
      userApi.current(),
      assessmentApi.history(),
      announcementApi.list(),
      chatApi.favorites({ size: 50 }),
      settingsApi.get(),
      systemApi.policy(),
      notificationApi.unreadCount(),
    ]);

    sessions.value = sessionData || [];
    scales.value = scaleData || [];
    articles.value = articleData || [];
    profile.value = userData || null;
    assessmentHistory.value = historyData || [];
    announcements.value = (announcementData || []).filter(isRecentAnnouncement);
    loadReadAnnouncementIds();
    favorites.value = favoriteData?.items || [];
    userSettings.value = settingsData || null;
    systemPolicy.value = policyData || null;
    unreadNotificationCount.value = unreadData?.count ?? 0;
    disclaimerVisible.value = true;
    // 日记列表按所选时间范围单独加载（内部并行拉列表与趋势）
    await loadDiaryEntries(0);
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    loading.value = false;
    authChecking.value = false;
  }
}

async function createDiary(data) {
  try {
    await diaryApi.create(data);
    // 写完跳回第一页看最新的，范围沿用用户当前选择
    await loadDiaryEntries(0);
    diaryViewRef.value?.clearDraft();
    notify('日记已保存');
  } catch (requestError) {
    notify(requestError.message, 3000);
  }
}

async function deleteDiary(diary) {
  // 删除不可恢复，走通用二次确认（danger 红警示态）
  askConfirm({
    title: '删除日记',
    message: '这篇日记删除后将无法恢复，确定继续吗？',
    confirmText: '删除',
    danger: true,
    action: async () => {
      await diaryApi.remove(diary.id);
      // 必须重新拉：只在前端数组里 filter 会让分页的 total 对不上
      await loadDiaryEntries();
      notify('日记已删除');
    },
  });
}

async function updateDiary(diary, data) {
  try {
    await diaryApi.update(diary.id, data);
    // 情绪可能改了，趋势图也要跟着变，所以整体重拉
    await loadDiaryEntries();
    notify('日记已更新');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

/** 「最好心情」的排序权重：数值越大越正面，与 DiaryView 的 MOOD_HEIGHT 同一口径 */
const MOOD_RANK = { HAPPY: 4, CALM: 3, STRESSED: 2, ANXIOUS: 1, LOW: 0 };

/** 趋势柱子上限：超过就按「每桶 N 个记录日」合并，保证柱宽可读 */
const TREND_MAX_BARS = 14;

/**
 * 趋势聚合，两级：
 * 1) 按天合并（后端 date 是完整时间戳，截前 10 位），当天多篇取最好心情；
 * 2) 记录日超过 TREND_MAX_BARS 时再按桶合并——每桶取该段最好心情，
 *    桶附带 dateEnd/count，供悬停提示显示范围与篇数。
 */
function aggregateTrendByDay(points) {
  const byDay = new Map();
  for (const point of points || []) {
    // 后端 date 是完整时间戳（2026-12-15T04:48:33Z），截前 10 位才是日期
    const day = String(point.date).slice(0, 10);
    const prev = byDay.get(day);
    if (!prev || (MOOD_RANK[point.emotion] ?? -1) > (MOOD_RANK[prev.emotion] ?? -1)) {
      byDay.set(day, { ...point, date: day });
    }
  }
  const days = [...byDay.entries()]
    .sort(([d1], [d2]) => (d1 < d2 ? -1 : d1 > d2 ? 1 : 0))
    .map(([, point]) => point);
  if (days.length <= TREND_MAX_BARS) {
    return days;
  }
  const bucketSize = Math.ceil(days.length / TREND_MAX_BARS);
  const buckets = [];
  for (let i = 0; i < days.length; i += bucketSize) {
    const group = days.slice(i, i + bucketSize);
    const best = group.reduce((a, b) => ((MOOD_RANK[b.emotion] ?? -1) > (MOOD_RANK[a.emotion] ?? -1) ? b : a));
    buckets.push({ ...best, dateEnd: group[group.length - 1].date, count: group.length });
  }
  return buckets;
}

/** 把预设换算成 [startDate, endDate]，含首尾两天。 */
function rangeToDates(preset) {
  const format = (date) => {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  };
  const today = new Date();
  const daysAgo = (days) => {
    const date = new Date(today);
    date.setDate(date.getDate() - days);
    return format(date);
  };

  switch (preset) {
    case 'TODAY':
      return [format(today), format(today)];
    case 'YESTERDAY':
      return [daysAgo(1), daysAgo(1)];
    case 'LAST_24H':
      // 后端只按自然日过滤，这里用「昨天 + 今天」覆盖最近 24 小时，
      // 会多带出昨天的记录——比漏掉跨零点的日记要好。
      return [daysAgo(1), format(today)];
    case 'LAST_14':
      return [daysAgo(13), format(today)];
    case 'LAST_30':
      return [daysAgo(29), format(today)];
    case 'THIS_MONTH':
      return [format(new Date(today.getFullYear(), today.getMonth(), 1)), format(today)];
    case 'LAST_MONTH':
      return [
        format(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
        format(new Date(today.getFullYear(), today.getMonth(), 0)),
      ];
    case 'LAST_7':
    default:
      return [daysAgo(6), format(today)];
  }
}

/** 当前实际要查的区间：自定义且有值时直接用，否则按预设算。 */
function resolveDiaryRange() {
  if (diaryPreset.value === 'CUSTOM' && diaryStart.value && diaryEnd.value) {
    return [diaryStart.value, diaryEnd.value];
  }
  return rangeToDates(diaryPreset.value);
}

/** 拉取当前时间范围内的日记列表与趋势，两者并行发，省一次往返。 */
async function loadDiaryEntries(page = diaryPage.value) {
  const [startDate, endDate] = resolveDiaryRange();
  diaryLoading.value = true;
  try {
    const [pageData, trendData] = await Promise.all([
      diaryApi.all(page, DIARY_PAGE_SIZE, startDate, endDate),
      diaryApi.trend(startDate, endDate),
    ]);
    diaryEntries.value = pageData.items || [];
    diaryPage.value = pageData.page || 0;
    diaryTotalPages.value = pageData.totalPages || 0;
    diaryTotal.value = pageData.total || 0;
    // 按天聚合：一天一根柱，当天多篇取「最好心情」（排序与 MOOD_HEIGHT 一致），升序让最新在右
    emotionTrend.value = aggregateTrendByDay(trendData);
  } catch (requestError) {
    notify(requestError.message, 3000);
  } finally {
    diaryLoading.value = false;
  }
}

/** 切换时间范围必须回到第 0 页，否则可能停在超出 totalPages 的页码上。 */
function changeDiaryRange({ preset, start, end }) {
  const unchanged = preset === diaryPreset.value
    && (preset !== 'CUSTOM' || (start === diaryStart.value && end === diaryEnd.value));
  if (unchanged && preset !== 'CUSTOM') {
    return;
  }
  diaryPreset.value = preset;
  if (preset === 'CUSTOM') {
    diaryStart.value = start || '';
    diaryEnd.value = end || '';
  } else {
    const [rangeStart, rangeEnd] = rangeToDates(preset);
    diaryStart.value = rangeStart;
    diaryEnd.value = rangeEnd;
  }
  diaryPage.value = 0;
  loadDiaryEntries(0);
}

async function analyzeDiary(diary, force = false) {
  if (diaryAnalysisLoading.value) {
    return;
  }

  diaryAnalysisLoading.value = true;
  analyzingDiary.value = diary;
  error.value = '';
  try {
    const result = await diaryApi.analyze(diary.id, force);
    diaryAnalysis.value = stripMarkdown(result.analysis) || '暂时没有生成分析内容，请稍后再试。';
    diaryAnalysisOpen.value = true;
  } catch (requestError) {
    error.value = requestError.message || 'AI 分析暂时不可用';
  } finally {
    diaryAnalysisLoading.value = false;
  }
}

/**
 * 去掉模型偶尔带出来的 Markdown 标记。
 *
 * 弹窗按纯文本渲染（white-space: pre-wrap 保留换行），星号和井号原样显示会很难看。
 * 后端提示词已经要求纯文本，这里主要兜住两类情况：改提示词之前存下的历史结论，
 * 以及模型没完全照做时冒出来的 ** 加粗。编号（1. 2. 3.）保留，它本身就是可读结构。
 */
function stripMarkdown(text) {
  if (!text) {
    return '';
  }
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '· ');
}

function closeDiaryAnalysis() {
  // 只隐藏，不清内容：结论已落库，下次点「AI 分析」直接读库返回，不再花一次模型调用。
  diaryAnalysisOpen.value = false;
}

async function openSession(session) {
  currentSessionId.value = session.id;
  chatMode.value = session.mode || 'COMPANION';
  messages.value = await chatApi.history(session.id);
  resumePendingReply(session.id);
}

/**
 * 服务端生成不再绑定连接：切走只是看不到增量，答案会继续写完并落库。
 * 切回来时如果那一轮还没结束，这里轮询几次，等回复出现就补上，
 * 否则用户会看到一个只有提问、没有回答的会话。
 */
async function resumePendingReply(sessionId) {
  const key = String(sessionId);
  const isPending = () => [...pendingSessions.value].some((id) => String(id) === key);
  if (!isPending()) {
    return;
  }

  for (let attempt = 0; attempt < 30; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (String(currentSessionId.value) !== key) {
      return; // 又切到别的会话了，停掉轮询
    }

    const history = await chatApi.history(sessionId).catch(() => null);
    if (history) {
      const last = history[history.length - 1];
      if (last && last.role === 'ASSISTANT' && last.content) {
        messages.value = history;
        return;
      }
    }
    if (!isPending()) {
      // 这一轮刚结束、但取数取在了落库之前：再拉一次，拿到最终结果
      const finalHistory = await chatApi.history(sessionId).catch(() => null);
      if (finalHistory && String(currentSessionId.value) === key) {
        messages.value = finalHistory;
      }
      return;
    }
  }
}

async function createSession() {
  currentSessionId.value = `draft-${Date.now()}`;
  messages.value = [];
  chatMode.value = 'COMPANION';
  notify('已创建新会话');
}

async function archiveSession(session) {
  await chatApi.archive(session.id);
  sessions.value = sessions.value.filter((item) => item.id !== session.id);

  if (currentSessionId.value === session.id) {
    currentSessionId.value = null;
    messages.value = [];
  }
}

async function openArchivedSessions() {
  archivedSessionsLoading.value = true;
  error.value = '';
  try {
    archivedSessions.value = await chatApi.archived();
    archivedSessionsVisible.value = true;
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    archivedSessionsLoading.value = false;
  }
}

async function unarchiveSession(session) {
  try {
    const restored = await chatApi.unarchive(session.id);
    archivedSessions.value = archivedSessions.value.filter((item) => item.id !== session.id);
    sessions.value = [restored, ...sessions.value];
    notify('会话已取消归档');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

/** 会话删除不可恢复，统一走 ConfirmDialog 二次确认。 */
function deleteArchivedSession(session) {
  askConfirm({
    title: '删除会话',
    message: `删除“${session.name || '未命名会话'}”后将无法恢复，确定继续吗？`,
    confirmText: '永久删除',
    danger: true,
    action: async () => {
      await chatApi.remove(session.id);
      archivedSessions.value = archivedSessions.value.filter((item) => item.id !== session.id);
      notify('会话已永久删除');
    },
  });
}

async function renameSession(session, name) {
  const updated = await chatApi.rename(session.id, name);
  const index = sessions.value.findIndex((item) => item.id === session.id);
  if (index >= 0) {
    sessions.value[index] = updated;
  }
}

async function togglePinSession(session) {
  const updated = await chatApi.togglePin(session.id);
  sessions.value = sessions.value
    .map((item) => (item.id === session.id ? updated : item))
    .sort((left, right) => {
      if (left.pinned !== right.pinned) {
        return Number(right.pinned) - Number(left.pinned);
      }
      return new Date(right.latestMessageAt) - new Date(left.latestMessageAt);
    });
}

async function clearContext(sessionId) {
  await chatApi.clearContext(sessionId);
  messages.value = [];
  notify('已开启新的对话上下文');
}

async function updateChatMode(mode) {
  chatMode.value = mode;
  await chatApi.updateSettings(currentSessionId.value, mode);
}

async function toggleFavorite(message) {
  try {
    const nextFavorite = !message.favorite;
    await chatApi.favoriteMessage(message.id, nextFavorite);
    const currentMessage = messages.value.find((item) => item.id === message.id);
    if (currentMessage) {
      currentMessage.favorite = nextFavorite;
    }
    await loadFavorites();
  } catch (requestError) {
    error.value = requestError.message;
  }
}

/** 收藏列表统一走分页信封，会话内展示时按当前会话过滤。 */
async function loadFavorites() {
  try {
    const sessionId = String(currentSessionId.value || '').startsWith('draft-')
      ? undefined
      : currentSessionId.value;
    const result = await chatApi.favorites({ size: 50, sessionId });
    favorites.value = result.items || [];
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function searchArticles(keyword) {
  try {
    articles.value = await articleApi.list(keyword);
  } catch (requestError) {
    error.value = requestError.message;
  }
}

/** 当前会话是否有一轮回复正在生成。 */
function isCurrentSessionPending() {
  return [...pendingSessions.value].some(
    (id) => String(id) === String(currentSessionId.value),
  );
}

/** 当前会话名下排队中的消息，供界面展示。 */
const currentSendQueue = computed(() =>
  sendQueue.value.filter((item) => String(item.sessionId) === String(currentSessionId.value)),
);

/** 入队。超出上限只提示，不静默丢弃。 */
function enqueueMessage(content) {
  const sameSession = currentSendQueue.value;
  if (sameSession.length >= MAX_QUEUE) {
    notify(`最多排队 ${MAX_QUEUE} 条，等 AI 回复完这几条再来吧`);
    return;
  }
  sendQueue.value.push({
    id: `q-${Date.now()}-${sendQueue.value.length}`,
    sessionId: currentSessionId.value,
    content,
  });
}

/**
 * 取队首接着发。
 *
 * 故意不返回 Promise、调用处也不 await：调用点在 deliverMessage 的 finally 里，
 * 等它会把流结束后的清理卡住。
 */
function drainQueue() {
  if (isCurrentSessionPending()) {
    return;
  }
  const index = sendQueue.value.findIndex(
    (item) => String(item.sessionId) === String(currentSessionId.value),
  );
  if (index === -1) {
    return;
  }
  // 队首正在被编辑：整条队列等着，不跳过它去发下一条（顺序不能乱），
  // 也不能把没改完的旧内容发出去。编辑结束时会由 onQueueEditEnd 再触发一次。
  if (sendQueue.value[index].id === editingQueueId.value) {
    return;
  }
  const [next] = sendQueue.value.splice(index, 1);
  // 走 sendMessage 而不是 deliverMessage：敏感词预校验一条都不能跳。
  sendMessage(next.content);
}

function onQueueEditStart(id) {
  editingQueueId.value = id;
}

function onQueueEditEnd() {
  editingQueueId.value = null;
  // 队列刚才可能因为「正在编辑」被卡住，这里补一次。
  drainQueue();
}

function updateQueuedMessage({ id, content }) {
  if (!content) {
    removeQueuedMessage(id);
    return;
  }
  const item = sendQueue.value.find((queued) => queued.id === id);
  if (item) {
    item.content = content;
  }
}

function removeQueuedMessage(id) {
  sendQueue.value = sendQueue.value.filter((queued) => queued.id !== id);
}

/**
 * 切回某个会话时，若它还有排队消息且这一轮已结束，就接着发。
 *
 * 多会话并行时会出现这种空档：A 的流结束时用户正在看 B，
 * 那次 drainQueue 找的是 B 的队列，A 的队列项要等到这个 watch 才被处理。
 */
watch(currentSessionId, () => drainQueue());

/** 发送前预校验：命中敏感内容时先温和提示，用户确认后再真正发送。 */
async function sendMessage(content, skipCheck = false) {
  if (!content || !currentSessionId.value) {
    return;
  }

  // AI 还在回复这个会话：先排队。必须在敏感词预校验之前拦下，
  // 否则排队中的消息会先弹一次高危确认，用户以为它已经发出去了。
  // 队列被「正在编辑」卡住时同样要排队——否则输入框这条会插到编辑项前面。
  const blockedByEdit =
    currentSendQueue.value.length > 0 && currentSendQueue.value[0].id === editingQueueId.value;
  if (isCurrentSessionPending() || blockedByEdit) {
    enqueueMessage(content);
    return;
  }

  if (skipCheck) {
    await deliverMessage(content);
    return;
  }

  try {
    const result = await chatApi.sensitiveCheck(content);
    if (result?.triggered) {
      pendingSensitive.value = {
        content,
        prompt: result.prompt,
        level: result.level,
        hotline: result.hotline,
      };
      return;
    }
  } catch {
    // 预校验失败不阻断发送，服务端仍会执行强制校验。
  }

  await deliverMessage(content);
}

function cancelSensitiveSend() {
  pendingSensitive.value = null;
}

async function continueSensitiveSend() {
  const pending = pendingSensitive.value;
  pendingSensitive.value = null;
  if (pending) {
    await sendMessage(pending.content, true);
  }
}

async function deliverMessage(content) {
  if (!content || !currentSessionId.value) {
    return;
  }

  if (String(currentSessionId.value).startsWith('draft-')) {
    const session = await chatApi.create({});
    currentSessionId.value = session.id;
    chatMode.value = session.mode || 'COMPANION';
  }

  const requestSessionId = currentSessionId.value;
  pendingSessions.value = new Set(pendingSessions.value).add(requestSessionId);
  messages.value.push({ role: 'USER', content });
  messages.value.push({ role: 'ASSISTANT', content: '' });
  const assistantIndex = messages.value.length - 1;
  if (!sessions.value.some((session) => String(session.id) === String(currentSessionId.value))) {
    sessions.value.unshift({
      id: currentSessionId.value,
      name: content.slice(0, 255),
      preview: content,
      latestMessageAt: new Date().toISOString(),
      mode: chatMode.value,
    });
  }

  const streamWriter = createStreamWriter(messages.value[assistantIndex]);

  try {
    await streamChat(currentSessionId.value, content, (eventName, data) => {
      if (eventName === 'ping') {
        return;
      }

      let payload = {};
      if (data) {
        try {
          payload = JSON.parse(data);
        } catch (parseError) {
          error.value = 'AI 返回的数据格式无效';
          return;
        }
      }

      if (eventName === 'message') {
        if (String(currentSessionId.value) === String(requestSessionId)
            && messages.value[assistantIndex]) {
          streamWriter.push(payload.content || '');
        }
      }

      if (eventName === 'done') {
        // 后端落库后才把消息 id 回传（done 事件）。不补上 id，本地消息就没有 id：
        // 操作条 v-if="message.id" 不渲染（复制/收藏按钮消失），收藏也会打到 /undefined/favorite。
        if (String(currentSessionId.value) === String(requestSessionId)
            && messages.value[assistantIndex]
            && payload.messageId != null) {
          messages.value[assistantIndex].id = payload.messageId;
        }
      }

      if (eventName === 'risk') {
        streamWriter.finish();
        if (String(currentSessionId.value) === String(requestSessionId)
            && messages.value[assistantIndex]) {
          const hotlineText = payload.hotline ? `\n心理援助热线：${payload.hotline}` : '';
          messages.value[assistantIndex].content = `${payload.message || ''}${hotlineText}`;
        }
        riskTriggered.value = true;
        notify('检测到危机风险，请优先联系专业援助');
      }

      if (eventName === 'error') {
        streamWriter.finish();
        if (String(currentSessionId.value) === String(requestSessionId)
            && messages.value[assistantIndex]
            && !messages.value[assistantIndex].content) {
          messages.value[assistantIndex].content = payload.message || 'AI 服务暂时不可用';
        }
        notify(payload.message || 'AI 服务暂时不可用');
      }
    });
  } catch (requestError) {
    streamWriter.finish();
    if (String(currentSessionId.value) === String(requestSessionId)
        && messages.value[assistantIndex]
        && !messages.value[assistantIndex].content) {
      messages.value[assistantIndex].content = requestError.message;
    }
    notify(requestError.message);
  } finally {
    streamWriter.finish();
    playMessageSound();
    const nextPending = new Set(pendingSessions.value);
    nextPending.delete(requestSessionId);
    pendingSessions.value = nextPending;
    // 必须先清 pending 再取队列，否则 sendMessage 会误判「还在忙」又把消息塞回队列。
    drainQueue();
  }
}

async function startAssessment(scale) {
  selectedScale.value = await assessmentApi.detail(scale.id);
  const answers = {};
  selectedScale.value.questions.forEach((question) => {
    answers[question.id] = question.type === 'MULTIPLE' ? [] : question.type === 'MATRIX' ? {} : '';
  });
  report.value = { answers, otherAnswers: {} };
  assessmentAnalysisLoading.value = false;
}

async function submitAssessment() {
  const answers = selectedScale.value.questions.map((question) => {
    const value = report.value.answers[question.id];
    if (question.type === 'TEXT') {
      return { questionId: question.id, textAnswer: value };
    }
    if (question.type === 'MULTIPLE') {
      return {
        questionId: question.id,
        optionIds: value,
        otherAnswer: report.value.otherAnswers?.[question.id] || null,
      };
    }
    if (question.type === 'MATRIX') {
      return { questionId: question.id, matrixAnswers: value };
    }
    return {
      questionId: question.id,
      optionId: Number(value),
      otherAnswer: report.value.otherAnswers?.[question.id] || null,
    };
  });

  // 报告 VO 不含作答数据，保留一份在 report 里，表单提交后仍能正常渲染。
  const submittedAnswers = report.value.answers;
  const submittedOther = report.value.otherAnswers || {};
  const result = await assessmentApi.submit({
    scaleId: selectedScale.value.id,
    answers,
  });
  report.value = {
    ...result,
    answers: submittedAnswers,
    otherAnswers: submittedOther,
  };
  assessmentHistory.value = await assessmentApi.history();
  notify('测评报告已生成');
}

/** 返回量表列表，清空当前作答状态。 */
function exitAssessment() {
  selectedScale.value = null;
  report.value = null;
}

async function analyzeAssessment() {
  if (!report.value?.resultId || assessmentAnalysisLoading.value) {
    return;
  }

  assessmentAnalysisLoading.value = true;
  error.value = '';
  try {
    const result = await assessmentApi.analyze(report.value.resultId);
    report.value = {
      ...report.value,
      aiAnalysis: result.analysis,
    };
  } catch (requestError) {
    error.value = requestError.message || 'AI 分析暂时不可用';
  } finally {
    assessmentAnalysisLoading.value = false;
  }
}

async function showArticle(article) {
  selectedArticle.value = await articleApi.detail(article.id);
}

async function logout() {
  await userApi.logout();
  window.location.reload();
}

async function saveProfile(data) {
  try {
    profile.value = await userApi.updateProfile(data);
    notify('资料已更新');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function uploadAvatar(file) {
  avatarUploading.value = true;
  try {
    profile.value = await userApi.uploadAvatar(file);
    notify('头像已更新');
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    avatarUploading.value = false;
  }
}

async function changePassword(data) {
  try {
    await userApi.updatePassword(data);
    notify('密码已更新');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

/** 主题与字号只作用在根元素上，取值来自后端保存的个人设置。 */
function applyAppearance(settings) {
  const root = document.documentElement;
  root.classList.toggle('mh-theme-dark', settings?.theme === 'DARK');
  root.classList.remove('mh-font-small', 'mh-font-medium', 'mh-font-large');
  root.classList.add(`mh-font-${(settings?.fontScale || 'MEDIUM').toLowerCase()}`);
}

/** 消息提示音由 Web Audio 现场合成，不引入任何音频素材。 */
function playMessageSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!userSettings.value?.messageSound || !AudioContextClass) {
    return;
  }

  const context = new AudioContextClass();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = 660;
  gain.gain.setValueAtTime(0.06, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.24);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.24);
  oscillator.addEventListener('ended', () => context.close());
}

/**
 * 按“流式输出打字速度”把 SSE 片段逐步写入气泡。
 * FAST 直接写入；其它档位先缓存，再按固定间隔成块刷出。
 */
function createStreamWriter(message) {
  const interval = STREAM_INTERVAL[userSettings.value?.streamSpeed];
  if (!interval) {
    return {
      push: (chunk) => {
        message.content += chunk;
      },
      finish: () => {},
    };
  }

  let buffer = '';
  const timerId = window.setInterval(() => {
    if (!buffer) {
      return;
    }
    message.content += buffer.slice(0, 6);
    buffer = buffer.slice(6);
  }, interval);

  return {
    push: (chunk) => {
      buffer += chunk;
    },
    finish: () => {
      window.clearInterval(timerId);
      message.content += buffer;
      buffer = '';
    },
  };
}

async function refreshUnreadNotificationCount() {
  if (!authenticated.value || !profile.value) {
    return;
  }

  try {
    const result = await notificationApi.unreadCount();
    unreadNotificationCount.value = result?.count ?? 0;
  } catch {
    // 低频轮询失败不打断当前页面，下一次轮询会继续尝试。
  }
}

async function loadNotifications(page = 0) {
  notificationLoading.value = true;
  try {
    const result = await notificationApi.list(page, NOTIFICATION_PAGE_SIZE);
    notifications.value = result.items || [];
    notificationPage.value = result.page || 0;
    notificationTotalPages.value = result.totalPages || 0;
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    notificationLoading.value = false;
  }
}

/** 铃铛是公告与个人通知的统一入口，展开时才拉取对应列表。 */
function switchNotificationTab(tab) {
  notificationTab.value = tab;
  if (tab === 'notification') {
    loadNotifications(0);
    return;
  }
  refreshAnnouncements();
}

async function markNotificationRead(notification) {
  if (notification.read) {
    return;
  }

  try {
    await notificationApi.markRead(notification.id);
    notification.read = true;
    await refreshUnreadNotificationCount();
  } catch (requestError) {
    error.value = requestError.message;
  }
}

/** 打开通知详情：顺手标记已读，和公告的交互保持一致。 */
function openNotificationDetail(notification) {
  markNotificationRead(notification);
  selectedNotification.value = notification;
}

function closeNotificationDetail() {
  selectedNotification.value = null;
}

function handleNotificationCardKeydown(event, notification) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    openNotificationDetail(notification);
  }
}

async function markAllNotificationsRead() {
  try {
    await notificationApi.markAllRead();
    notifications.value = notifications.value.map((item) => ({ ...item, read: true }));
    unreadNotificationCount.value = 0;
  } catch (requestError) {
    error.value = requestError.message;
  }
}

function changeNotificationPage(page) {
  if (page < 0 || (notificationTotalPages.value && page >= notificationTotalPages.value)) {
    return;
  }
  loadNotifications(page);
}

async function exportSession(session, format) {
  if (exporting.value) {
    return;
  }

  exporting.value = true;
  error.value = '';
  try {
    const filename = await chatApi.exportSession(session.id, format);
    notify(`已导出 ${filename}`, 2600);
  } catch (requestError) {
    notify(requestError.message, 3000);
  } finally {
    exporting.value = false;
  }
}

async function saveSettings(data) {
  // 自动保存：正在保存时再改动选项，只记录最新表单；本轮结束后补发最新值。
  settingsSavePending = data;
  if (settingsSaving.value) {
    return;
  }

  settingsSaving.value = true;
  settingsMessageError.value = false;
  settingsMessage.value = '';
  window.clearTimeout(settingsMessageTimer);
  try {
    let latestResponse = null;
    while (settingsSavePending) {
      const payload = settingsSavePending;
      settingsSavePending = null;
      latestResponse = await settingsApi.update(payload);
    }
    // 只在队列清空后一次性回写：避免中间响应回填 watcher，把用户刚点的新选项闪回旧值。
    if (latestResponse) {
      userSettings.value = latestResponse;
    }
    settingsMessage.value = '已保存';
    settingsMessageError.value = false;
  } catch (requestError) {
    settingsSavePending = null;
    settingsMessage.value = requestError.message || '保存失败，请稍后重试';
    settingsMessageError.value = true;
    notify(requestError.message || '保存失败，请稍后重试', 3000);
  } finally {
    settingsSaving.value = false;
    window.clearTimeout(settingsMessageTimer);
    settingsMessageTimer = window.setTimeout(() => {
      settingsMessage.value = '';
      settingsMessageError.value = false;
    }, 3000);
  }
}

async function submitFeedback(data) {
  try {
    await feedbackApi.submit(data);
    notify('反馈已提交，感谢你的建议');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

/**
 * 申请注销：提交后进入 7 天冷静期，期间重新登录即可取消；
 * 到期才清除昵称/头像等资料并匿名化保留业务数据，所以先二次确认再提交。
 */
function deactivateAccount() {
  askConfirm({
    title: '申请注销账号',
    message: '提交后进入 7 天冷静期：期间重新登录当前账号即可取消注销；到期后昵称、头像等资料会被清除，聊天、日记与测评数据将匿名化保留，且不可恢复。确定提交吗？',
    confirmText: '提交注销申请',
    danger: true,
    action: async () => {
      await settingsApi.deactivate();
      notify('已提交注销申请，7 天内登录可取消', 3200);
      window.setTimeout(() => window.location.reload(), 1100);
    },
  });
}

async function startScaleFromExtras(scaleId) {
  try {
    await startAssessment({ id: scaleId });
    active.value = 'assessment';
    navigate('/assessment');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

function refreshBellCounters() {
  refreshAnnouncements();
  refreshUnreadNotificationCount();
}

watch(userSettings, (settings) => applyAppearance(settings));

// 管理端发布量表或文章后，已打开的页面不会自行感知；每次切到对应导航就重拉一次
// 列表，新内容无需刷新页面即可出现。重拉失败保留现有列表，静默降级，
// 下一次进入该导航时会再次尝试。
watch(active, async (view) => {
  if (!authenticated.value) {
    return;
  }

  try {
    if (view === 'assessment') {
      scales.value = (await assessmentApi.scales()) || [];
    } else if (view === 'articles') {
      articles.value = (await articleApi.list()) || [];
    } else if (view === 'settings' && !archivedSessionsVisible.value) {
      // 设置页左侧分类与「会话与账号」要显示归档数量：进入时静默同步一次，
      // 不等到点开归档页才拉取（否则未点开前徽标一直是 0）。
      archivedSessions.value = (await chatApi.archived()) || [];
    }
  } catch {
    // 拉取失败不打断用户当前页面，保留旧列表。
  }
});

onMounted(() => {
  applyLocation();
  window.addEventListener('popstate', applyLocation);
  window.addEventListener('mh-auth-expired', handleAuthExpired);
  document.addEventListener('click', closeProfileMenu);
  window.addEventListener('keydown', handleAnnouncementKeydown);
  announcementPollingId = window.setInterval(refreshBellCounters, BELL_POLL_INTERVAL);
  loadData();
});

onBeforeUnmount(() => {
  window.removeEventListener('popstate', applyLocation);
  window.removeEventListener('mh-auth-expired', handleAuthExpired);
  document.removeEventListener('click', closeProfileMenu);
  window.removeEventListener('keydown', handleAnnouncementKeydown);
  window.clearInterval(announcementPollingId);
});
</script>

<template>
  <LoginView
    v-if="!authChecking && !authenticated"
    @success="handleLoginSuccess"
  />
  <div v-else-if="!authChecking" class="shell">
    <AppSidebar
      :active="active"
      :admin-section="adminSection"
      :relax-section="relaxSection"
      :extras-section="extrasSection"
      :open="mobileOpen"
      :is-admin="profile?.role === 'ADMIN'"
      :sessions="sessions"
      :current-session-id="currentSessionId"
      :profile="profile"
      :avatar="profile?.avatarUrl ? apiUrl(profile.avatarUrl) : ''"
      @select="selectModule"
      @select-admin="selectAdminSection"
      @select-relax="selectRelaxSection"
      @select-extras="selectExtrasSection"
      @close="mobileOpen = false"
      @logout="logout"
      @open-session="onSidebarOpenSession"
      @create-session="onSidebarCreateSession"
      @session-action="onSidebarSessionAction"
      @go="selectProfileMenu"
      :bell-unread-count="bellUnreadCount"
      :is-draft="isNewDraft"
      @open-notifications="toggleAnnouncementModal"
    />

    <!-- 左侧抽屉（导航 / 会话）的遮罩：点空白处即收起。桌面端 CSS 里 display: none -->
    <div
      v-if="mobileOpen || sessionDrawerOpen"
      class="drawer-backdrop"
      @click="closeDrawers"
    ></div>

    <main :class="{ 'settings-layout': active === 'settings' }">
      <header class="app-header" :data-active="active">
        <div class="mobile-header-buttons">
          <button class="icon mobile-menu" @click="openSidebar">
            <Menu :size="21" />
          </button>
          <button
            v-if="active === 'chat'"
            class="icon mobile-sessions"
            type="button"
            aria-label="打开会话列表"
            :aria-expanded="sessionDrawerOpen"
            @click="openSessionDrawer"
          >
            <MessagesSquare :size="20" />
          </button>
        </div>
        <div class="header-title">
          <span class="eyebrow">{{ active === 'chat' ? currentSessionName : titles[active] }}</span>
          <span v-if="active === 'chat'" class="header-meta">
            {{ messages.length }} 条消息 · {{ chatMode === 'ANALYTICAL' ? '理性分析' : '温柔陪伴' }}
          </span>
          <span v-if="subtitles[active]" class="header-sub">{{ subtitles[active] }}</span>
          <h1>{{ titles[active] }}</h1>
        </div>
<div v-if="profile" class="header-actions">
          <button
            v-if="active === 'chat'"
            class="notification-trigger aside-toggle"
            type="button"
            aria-label="会话信息"
            title="会话信息"
            @click="chatViewRef?.toggleAside()"
          >
            <PanelRight :size="19" />
          </button>
          <div class="profile-menu-wrap">
            <button
              class="header-user profile-trigger"
              type="button"
              :aria-expanded="profileMenuOpen"
              aria-haspopup="menu"
              @click="toggleProfileMenu"
            >
              <img
                v-if="profile.avatarUrl && !headerAvatarFailed"
                class="avatar profile-avatar-image"
                :src="apiUrl(profile.avatarUrl)"
                alt="用户头像"
                @error="headerAvatarFailed = true"
              />
              <span v-else class="avatar">{{ profile.nickname?.slice(0, 1) || 'U' }}</span>
              <span>{{ profile.nickname }}</span>
              <UserRound :size="16" />
            </button>
            <div v-if="profileMenuOpen" class="profile-menu" role="menu">
              <button type="button" role="menuitem" @click="selectProfileMenu('profile')">
                <UserRound :size="16" />个人中心
              </button>
              <button type="button" role="menuitem" @click="selectProfileMenu('settings')">
                <Settings :size="16" />设置
              </button>
            </div>
          </div>
        </div>
      </header>

      <p v-if="loading" class="loading-state">正在加载...</p>
      <p v-if="error" class="error-banner">{{ error }}</p>
      <ChatView
        ref="chatViewRef"
        v-if="active === 'chat'"
        :sessions="sessions"
        :messages="messages"
        :favorites="favorites"
        :pending="pendingSessions.has(currentSessionId)"
        :queue="currentSendQueue"
        :current-session-id="currentSessionId"
        :mode="chatMode"
        :disclaimer-visible="disclaimerVisible"
        :assistant="assistantProfile"
        :crisis-tip="showCrisisTip"
        :hotlines="hotlines"
        :drawer-open="sessionDrawerOpen"
        @create="createSession"
        @open="openSession"
        @archive="archiveSession"
        @rename="renameSession"
        @pin="togglePinSession"
        @clear="clearContext"
        @send="sendMessage"
        @queue-edit="updateQueuedMessage"
        @queue-edit-start="onQueueEditStart"
        @queue-edit-end="onQueueEditEnd"
        @queue-remove="removeQueuedMessage"
        @mode="updateChatMode"
        @favorite="toggleFavorite"
        @load-favorites="loadFavorites"
        @export="exportSession"
        @close-drawer="sessionDrawerOpen = false"
      />
      <AssessmentView
        v-else-if="active === 'assessment'"
        :scales="scales"
        :selected-scale="selectedScale"
        :report="report"
        :history="assessmentHistory"
        @start="startAssessment"
        @submit="submitAssessment"
        @analyze="analyzeAssessment"
        @back="exitAssessment"
        :analysis-loading="assessmentAnalysisLoading"
      />
      <ArticleView
        v-else-if="active === 'articles'"
        :articles="articles"
        :selected-article="selectedArticle"
        @open="showArticle"
        @back="selectedArticle = null"
        @search="searchArticles"
      />
      <DiaryView
        v-else-if="active === 'diary'"
        ref="diaryViewRef"
        :entries="diaryEntries"
        :trend="emotionTrend"
        :preset="diaryPreset"
        :start-date="diaryStart"
        :end-date="diaryEnd"
        :entries-loading="diaryLoading"
        :analysis-loading="diaryAnalysisLoading"
        :page="diaryPage"
        :total-pages="diaryTotalPages"
        :total="diaryTotal"
        @create="createDiary"
        @delete="deleteDiary"
        @update="updateDiary"
        @analyze="analyzeDiary"
        @range-change="changeDiaryRange"
        @page="loadDiaryEntries"
      />
      <RelaxView
        v-else-if="active === 'relax'"
        :section="relaxSection"
      />
      <ExtrasView
        v-else-if="active === 'extras'"
        :section="extrasSection"
        @start-scale="startScaleFromExtras"
        @notify="notify"
      />
      <AdminView
        v-else-if="active === 'admin' && profile?.role === 'ADMIN'"
        ref="adminViewRef"
        :section="adminSection"
        @navigate="selectAdminSection"
        @toast="notify"
      />
      <SettingsView
        v-else-if="active === 'settings'"
        class="settings-view"
        :archived-sessions="archivedSessions"
        :archived-visible="archivedSessionsVisible"
        :loading="archivedSessionsLoading"
        :settings="userSettings"
        :policy="systemPolicy"
        :saving="settingsSaving"
        :message="settingsMessage"
        :message-error="settingsMessageError"
        @open-archived="openArchivedSessions"
        @logout="logout"
        @back="archivedSessionsVisible = false"
        @unarchive="unarchiveSession"
        @delete="deleteArchivedSession"
        @save-settings="saveSettings"
        @submit-feedback="submitFeedback"
        @deactivate="deactivateAccount"
        @change-password="changePassword"
      />
      <ProfileView
        v-else
        :profile="profile"
        :avatar-uploading="avatarUploading"
        :assistant-settings="{ name: assistantProfile.name, avatarUrl: assistantProfile.avatarUrl, saving: assistantSaving }"
        @save-profile="saveProfile"
        @upload-avatar="uploadAvatar"
        @save-assistant="saveAssistantProfile"
        @upload-assistant-avatar="uploadAssistantAvatar"
        @clear-assistant-avatar="clearAssistantAvatar"
        @go-settings="selectProfileMenu('settings')"
      />
    </main>

    <DisclaimerModal
      :visible="disclaimerVisible"
      @close="acknowledgeDisclaimer"
    />
    <Transition name="annc">
    <div
      v-if="announcementModalOpen"
      class="announcement-modal-backdrop"
      role="presentation"
      @click.self="closeAnnouncementModal"
    >
      <section
        class="announcement-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-modal-title"
      >
        <div class="announcement-modal-head">
          <div>
            <span class="eyebrow">MESSAGE CENTER</span>
            <h2 id="announcement-modal-title">消息中心</h2>
          </div>
          <button
            class="icon"
            type="button"
            aria-label="关闭消息中心"
            title="关闭"
            @click="closeAnnouncementModal"
          >
            <X :size="19" />
          </button>
        </div>
        <div class="notification-tabs">
          <button
            type="button"
            :class="{ active: notificationTab === 'announcement' }"
            @click="switchNotificationTab('announcement')"
          >
            系统公告
          </button>
          <button
            type="button"
            :class="{ active: notificationTab === 'notification' }"
            @click="switchNotificationTab('notification')"
          >
            我的通知
          </button>
        </div>
        <template v-if="notificationTab === 'announcement'">
          <div v-if="!announcements.length" class="announcement-empty">
            暂无系统公告
          </div>
          <div v-else class="announcement-modal-list">
            <article
              v-for="announcement in announcements"
              :key="announcement.id"
              class="announcement-card"
              role="button"
              tabindex="0"
              @click="openAnnouncementDetail(announcement)"
              @keydown="handleAnnouncementCardKeydown($event, announcement)"
            >
              <div class="announcement-card-marker" aria-hidden="true" />
              <div class="announcement-card-body">
                <div class="announcement-card-meta">
                  <span>系统通知</span>
                  <time>{{ formatDateTime(announcement.createdAt) }}</time>
                </div>
                <h3>{{ announcement.title }}</h3>
                <p class="announcement-card-preview">{{ announcement.content }}</p>
              </div>
            </article>
          </div>
        </template>
        <div v-else class="notification-list-wrap">
          <p v-if="notificationLoading" class="loading-state">正在加载通知...</p>
          <div v-else-if="!notifications.length" class="announcement-empty">
            暂无个人通知
          </div>
          <div v-else class="notification-list">
            <article
              v-for="notification in notifications"
              :key="notification.id"
              class="notification-card"
              :class="{ unread: !notification.read }"
              role="button"
              tabindex="0"
              @click="openNotificationDetail(notification)"
              @keydown="handleNotificationCardKeydown($event, notification)"
            >
              <div class="notification-card-head">
                <strong>{{ notification.title }}</strong>
                <time>{{ formatDateTime(notification.createdAt) }}</time>
              </div>
              <p>{{ notification.content }}</p>
            </article>
          </div>
        </div>
        <div class="announcement-modal-foot">
          <!-- 公告页签保留说明文字；通知页签把分页挪到这一栏，替代原来那句提示 -->
          <span v-if="notificationTab === 'announcement'">仅显示最近 10 天的公告</span>
          <div v-else-if="notificationTotalPages > 1" class="pagination">
            <button
              class="text-button"
              type="button"
              :disabled="notificationPage <= 0"
              @click="changeNotificationPage(notificationPage - 1)"
            >
              上一页
            </button>
            <span>第 {{ notificationPage + 1 }} / {{ notificationTotalPages }} 页</span>
            <button
              class="text-button"
              type="button"
              :disabled="notificationPage >= notificationTotalPages - 1"
              @click="changeNotificationPage(notificationPage + 1)"
            >
              下一页
            </button>
          </div>
          <span v-else />
          <div class="announcement-modal-foot-actions">
            <button
              v-if="notificationTab === 'announcement'"
              class="secondary"
              type="button"
              @click="markAnnouncementsRead"
            >
              全部标为已读
            </button>
            <button v-else class="secondary" type="button" @click="markAllNotificationsRead">
              全部标为已读
            </button>
            <button class="primary-button" type="button" @click="closeAnnouncementModal">知道了</button>
          </div>
        </div>
      </section>
    </div>
    </Transition>
    <div
      v-if="selectedAnnouncement"
      class="announcement-detail-backdrop"
      role="presentation"
      @click.self="closeAnnouncementDetail"
    >
      <section
        class="announcement-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-detail-title"
      >
        <div class="announcement-detail-head">
          <div>
            <span class="eyebrow">SYSTEM NOTICE</span>
            <h2 id="announcement-detail-title">{{ selectedAnnouncement.title }}</h2>
          </div>
          <button
            class="icon"
            type="button"
            aria-label="关闭公告详情"
            title="关闭"
            @click="closeAnnouncementDetail"
          >
            <X :size="19" />
          </button>
        </div>
        <time class="announcement-detail-time">
          {{ formatDateTime(selectedAnnouncement.createdAt) }}
        </time>
        <div class="announcement-detail-content">
          <p>{{ selectedAnnouncement.content }}</p>
        </div>
        <div class="announcement-detail-actions">
          <button class="primary-button" type="button" @click="closeAnnouncementDetail">返回公告列表</button>
        </div>
      </section>
    </div>
    <div
      v-if="selectedNotification"
      class="announcement-detail-backdrop"
      role="presentation"
      @click.self="closeNotificationDetail"
    >
      <section
        class="announcement-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-detail-title"
      >
        <div class="announcement-detail-head">
          <div>
            <span class="eyebrow">MESSAGE</span>
            <h2 id="notification-detail-title">{{ selectedNotification.title }}</h2>
          </div>
          <button
            class="icon"
            type="button"
            aria-label="关闭通知详情"
            title="关闭"
            @click="closeNotificationDetail"
          >
            <X :size="19" />
          </button>
        </div>
        <time class="announcement-detail-time">
          {{ formatDateTime(selectedNotification.createdAt) }}
        </time>
        <div class="announcement-detail-content">
          <p>{{ selectedNotification.content }}</p>
        </div>
        <div class="announcement-detail-actions">
          <button class="primary-button" type="button" @click="closeNotificationDetail">返回通知列表</button>
        </div>
      </section>
    </div>
    <div
      v-if="diaryAnalysisOpen && diaryAnalysis"
      class="analysis-modal-backdrop"
      role="presentation"
      @click.self="closeDiaryAnalysis"
    >
      <section
        class="analysis-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="diary-analysis-title"
      >
        <div class="analysis-modal-head">
          <div>
            <span class="eyebrow">PERSONAL INSIGHT</span>
            <h2 id="diary-analysis-title">日记 AI 分析</h2>
          </div>
          <button
            class="icon"
            type="button"
            aria-label="关闭日记 AI 分析"
            title="关闭"
            @click="closeDiaryAnalysis"
          >
            <X :size="19" />
          </button>
        </div>
        <div class="analysis-modal-content">
          <p>{{ diaryAnalysis }}</p>
        </div>
        <div class="analysis-modal-actions">
          <span>内容仅供自我觉察参考，不构成医学诊断。</span>
          <div class="analysis-modal-buttons">
            <button
              class="text-button"
              type="button"
              :disabled="diaryAnalysisLoading"
              @click="analyzeDiary(analyzingDiary, true)"
            >
              {{ diaryAnalysisLoading ? '分析中…' : '重新分析' }}
            </button>
            <button class="primary-button" type="button" @click="closeDiaryAnalysis">知道了</button>
          </div>
        </div>
      </section>
    </div>
    <GentleReminder
      :visible="Boolean(pendingSensitive)"
      :prompt="pendingSensitive ? pendingSensitive.prompt : ''"
      :level="pendingSensitive ? pendingSensitive.level : 'CARE'"
      :hotline="pendingSensitive ? pendingSensitive.hotline : ''"
      @continue="continueSensitiveSend"
      @cancel="cancelSensitiveSend"
    />
    <ConfirmDialog
      :visible="Boolean(pendingConfirm)"
      :title="pendingConfirm ? pendingConfirm.title : '操作确认'"
      :message="pendingConfirm ? pendingConfirm.message : ''"
      :confirm-text="pendingConfirm ? pendingConfirm.confirmText : '确认'"
      :danger="pendingConfirm ? Boolean(pendingConfirm.danger) : false"
      :busy="confirmBusy"
      @confirm="runConfirmedAction"
      @cancel="cancelConfirm"
    />
    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
  <div v-else class="loading-state">正在验证登录状态...</div>
</template>
