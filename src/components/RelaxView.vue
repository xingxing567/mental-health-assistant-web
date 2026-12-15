<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import * as echarts from 'echarts';
import {
  Bomb,
  CircleDot,
  Gamepad2,
  Gauge,
  LayoutGrid,
  Moon,
  Palette,
  Pause,
  Play,
  Spade,
  Square,
  Wind,
} from 'lucide-vue-next';
import { formatDateTime } from '../utils/dateTime';
import { relaxApi } from '../api/modules';
import BubblePopGame from './BubblePopGame.vue';
import ColorRelaxGame from './ColorRelaxGame.vue';
import GameModal from './GameModal.vue';
import MemoryMatchGame from './MemoryMatchGame.vue';
import MineSweeperGame from './MineSweeperGame.vue';
import SpiderSolitaireGame from './SpiderSolitaireGame.vue';

const props = defineProps({
  section: { type: String, default: 'breathe' },
});

const RECORD_TYPE = {
  BREATHE: 'BREATHE',
  MEDITATION: 'MEDITATION',
};

const MAX_RECORD_SECONDS = 3600;
const TREND_DAYS = 30;
const STRESS_MIN = 1;
const STRESS_MAX = 10;

/** 4-7-8 呼吸法的三个阶段，秒数固定，前端只负责引导与计时。 */
const BREATH_PHASES = [
  { key: 'INHALE', label: '吸气', hint: '用鼻子缓慢吸气', seconds: 4 },
  { key: 'HOLD', label: '屏息', hint: '轻轻屏住呼吸', seconds: 7 },
  { key: 'EXHALE', label: '呼气', hint: '用嘴缓缓呼气', seconds: 8 },
];

/**
 * 放松小游戏。每个游戏都是一个 Vue 组件，由 GameModal 承载。
 * component / icon 都是组件定义，直接交给 <component :is> 渲染。
 * 引导文字写在各游戏组件顶部的 .game-hint 里，这里的 description 只用于卡片上的一句话说明。
 */
const GAMES = [
  {
    id: 'bubble-pop',
    name: '捏泡泡',
    tagline: '解压',
    description: '泡泡散落在画面里，慢慢捏破。没有任务，也没有输赢。',
    component: BubblePopGame,
    icon: CircleDot,
  },
  {
    id: 'memory-match',
    name: '记忆配对',
    tagline: '静心',
    description: '翻开卡片寻找相同图案。不限时间，也没有扣分。',
    component: MemoryMatchGame,
    icon: LayoutGrid,
  },
  {
    id: 'color-relax',
    name: '静心涂色',
    tagline: '放空',
    description: '用低饱和的颜色涂满线稿。不必好看，也没有对错。',
    component: ColorRelaxGame,
    icon: Palette,
  },
  {
    id: 'mine-sweeper',
    name: '扫雷',
    tagline: '推理',
    description: '翻开格子、避开地雷，靠数字推理出每一颗雷的位置。踩雷不算失败，点笑脸重开一局。',
    component: MineSweeperGame,
    icon: Bomb,
  },
  {
    id: 'spider-solitaire',
    name: '蜘蛛纸牌',
    tagline: '耐心',
    description: '把同花色的牌从 K 到 A 排成整叠。难度从单花色到四花色，随时可以撤销。',
    component: SpiderSolitaireGame,
    icon: Spade,
    /* 10 列牌桌要尽量大的牌面：弹窗收窄外边距（见 games.css 的 --wide 段） */
    wide: true,
  },
];

const overview = ref(null);
const meditations = ref([]);
const records = ref([]);
const stressLogs = ref([]);
const stressTrend = ref([]);
const loading = ref(false);
const message = ref('');
const error = ref('');

const breathing = ref(false);
const breathPhaseIndex = ref(0);
const breathSecondsLeft = ref(BREATH_PHASES[0].seconds);
const breathRounds = ref(0);
const breathElapsed = ref(0);
let breathTimerId;

const playingMeditationId = ref(null);
const meditationSegmentIndex = ref(0);
const meditationElapsed = ref(0);
let meditationTimerId;

const stressLevel = ref(5);
const stressNote = ref('');
const stressSaving = ref(false);

const stressTrendChart = ref(null);
let stressTrendChartInstance;

/*
 * 当前在弹窗里进行的游戏，为 null 表示弹窗关闭。
 * 用 shallowRef：game 里放着组件定义（component / icon），深代理会把它们包成响应式
 * 对象，传给 <component :is> 容易出问题；这里也没有深响应式的必要。
 */
const activeGame = shallowRef(null);

const currentPhase = computed(() => BREATH_PHASES[breathPhaseIndex.value]);

const currentMeditation = computed(() => meditations.value.find(
  (item) => item.id === playingMeditationId.value,
) || null);

const currentMeditationSegment = computed(() => {
  const meditation = currentMeditation.value;
  if (!meditation || !meditation.segments?.length) {
    return '';
  }
  return meditation.segments[meditationSegmentIndex.value] || '';
});

/** 本周平均压力：保留 1 位小数（overview 给的是原始浮点，如 7.5333） */
const weekAverageStressText = computed(() => {
  const value = overview.value?.weekAverageStress;
  return value == null ? '—' : Number(value).toFixed(1);
});

/** 压力档位文案：滑杆旁与打卡列表共用 */
function stressMood(level) {
  if (level == null) {
    return { text: '', tone: 'low' };
  }
  if (level <= 2) return { text: '很轻松', tone: 'low' };
  if (level <= 4) return { text: '比较平稳', tone: 'low' };
  if (level <= 6) return { text: '有点紧绷', tone: 'mid' };
  if (level <= 8) return { text: '压力偏大', tone: 'high' };
  return { text: '非常紧绷', tone: 'high' };
}

/** 最近练习展示：滤掉低于时长下限的历史误触记录（与保存阈值同口径） */
const visibleRecords = computed(() =>
  records.value.filter((record) => (record.durationSeconds ?? 0) >= MIN_RECORD_SECONDS),
);

/** 相对时间：今天→「今天 HH:mm」，今年→「MM-dd HH:mm」，更早→「YYYY-MM-dd」 */
function formatRelative(iso) {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return String(iso);
  }
  const pad = (n) => String(n).padStart(2, '0');
  const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();
  if (sameDay) {
    return `今天 ${hm}`;
  }
  const md = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (date.getFullYear() === now.getFullYear()) {
    return `${md} ${hm}`;
  }
  return `${date.getFullYear()}-${md}`;
}

const breathProgress = computed(() => {
  const total = currentPhase.value.seconds;
  return Math.max(0, Math.min(1, (total - breathSecondsLeft.value) / total));
});

function formatSeconds(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function openGame(game) {
  activeGame.value = game;
}

/**
 * 退出游戏的唯一入口。弹窗遮罩刻意没绑 click.self，
 * 点旁边的空白处不会关闭，必须点这个按钮才能离开。
 */
function exitGame() {
  activeGame.value = null;
}

async function loadOverview() {
  try {
    overview.value = await relaxApi.overview();
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function loadMeditations() {
  try {
    meditations.value = await relaxApi.meditations() || [];
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function loadRecords() {
  try {
    const page = await relaxApi.records(0, 10);
    records.value = page.items || [];
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function loadStressLogs() {
  try {
    const page = await relaxApi.stressLogs(0, 10);
    stressLogs.value = page.items || [];
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function loadStressTrend() {
  try {
    stressTrend.value = await relaxApi.stressTrend(TREND_DAYS) || [];
    await nextTick();
    renderStressTrend();
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function loadAll() {
  loading.value = true;
  error.value = '';
  await Promise.all([
    loadOverview(),
    loadMeditations(),
    loadRecords(),
    loadStressLogs(),
    loadStressTrend(),
  ]);
  loading.value = false;
}

function clearBreathTimer() {
  if (breathTimerId) {
    window.clearInterval(breathTimerId);
    breathTimerId = undefined;
  }
}

function advanceBreathPhase() {
  const nextIndex = (breathPhaseIndex.value + 1) % BREATH_PHASES.length;
  breathPhaseIndex.value = nextIndex;
  breathSecondsLeft.value = BREATH_PHASES[nextIndex].seconds;

  if (nextIndex === 0) {
    breathRounds.value += 1;
  }
}

function startBreathing() {
  clearBreathTimer();
  breathing.value = true;
  breathElapsed.value = 0;
  breathRounds.value = 0;
  breathPhaseIndex.value = 0;
  breathSecondsLeft.value = BREATH_PHASES[0].seconds;

  breathTimerId = window.setInterval(() => {
    breathElapsed.value += 1;

    if (breathElapsed.value >= MAX_RECORD_SECONDS) {
      stopBreathing(true);
      return;
    }

    if (breathSecondsLeft.value > 1) {
      breathSecondsLeft.value -= 1;
      return;
    }

    advanceBreathPhase();
  }, 1000);
}

/** 练习时长下限：更短的视为误触，不计入记录（避免狂点产生垃圾数据） */
const MIN_RECORD_SECONDS = 10;

/** 信息类提示自动消失：3 秒后清空，不再常驻页面（用户明确要求） */
let messageTimerId = null;
function flashMessage(text) {
  message.value = text;
  if (messageTimerId) {
    clearTimeout(messageTimerId);
  }
  messageTimerId = setTimeout(() => {
    message.value = '';
    messageTimerId = null;
  }, 3000);
}

function stopBreathing(saveRecord = false) {
  clearBreathTimer();
  breathing.value = false;

  if (!saveRecord) {
    return;
  }
  if (breathElapsed.value < MIN_RECORD_SECONDS) {
    flashMessage(`练习不足 ${MIN_RECORD_SECONDS} 秒，未计入记录`);
    return;
  }

  saveRelaxRecord({
    type: RECORD_TYPE.BREATHE,
    durationSeconds: breathElapsed.value,
    rounds: Math.max(breathRounds.value, 1),
  });
}

async function saveRelaxRecord(payload) {
  try {
    await relaxApi.createRecord(payload);
    await Promise.all([loadRecords(), loadOverview()]);
  } catch (requestError) {
    error.value = requestError.message;
  }
}

function clearMeditationTimer() {
  if (meditationTimerId) {
    window.clearInterval(meditationTimerId);
    meditationTimerId = undefined;
  }
}

/** 用浏览器内置语音合成朗读引导词，不引入任何音频素材。 */
function speakSegment(text) {
  if (!window.speechSynthesis || !text) {
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-CN';
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}

function playMeditation(meditation) {
  if (playingMeditationId.value === meditation.id) {
    stopMeditation(true);
    return;
  }

  stopMeditation(false);
  playingMeditationId.value = meditation.id;
  meditationSegmentIndex.value = 0;
  meditationElapsed.value = 0;
  speakSegment(currentMeditationSegment.value);

  meditationTimerId = window.setInterval(() => {
    meditationElapsed.value += 1;

    const segments = currentMeditation.value?.segments || [];
    if (meditationElapsed.value % 20 === 0 && meditationSegmentIndex.value < segments.length - 1) {
      meditationSegmentIndex.value += 1;
      speakSegment(segments[meditationSegmentIndex.value]);
    }

    if (meditationElapsed.value >= MAX_RECORD_SECONDS) {
      stopMeditation(true);
    }
  }, 1000);
}

function stopMeditation(saveRecord = false) {
  const meditationId = playingMeditationId.value;
  const elapsed = meditationElapsed.value;

  clearMeditationTimer();
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  playingMeditationId.value = null;
  meditationSegmentIndex.value = 0;

  if (!saveRecord || !meditationId) {
    return;
  }
  if (elapsed < MIN_RECORD_SECONDS) {
    flashMessage(`练习不足 ${MIN_RECORD_SECONDS} 秒，未计入记录`);
    return;
  }

  saveRelaxRecord({
    type: RECORD_TYPE.MEDITATION,
    durationSeconds: elapsed,
    rounds: null,
  });
}

/** 打卡成功后的冷却秒数：防连点产生重复数据 */
const stressCooldown = ref(0);
let stressCooldownTimerId = null;

function startStressCooldown() {
  stressCooldown.value = 6;
  if (stressCooldownTimerId) {
    clearInterval(stressCooldownTimerId);
  }
  stressCooldownTimerId = setInterval(() => {
    stressCooldown.value -= 1;
    if (stressCooldown.value <= 0) {
      clearInterval(stressCooldownTimerId);
      stressCooldownTimerId = null;
    }
  }, 1000);
}

async function submitStressLog() {
  if (stressSaving.value) {
    return;
  }

  stressSaving.value = true;
  error.value = '';
  try {
    await relaxApi.createStressLog({
      level: stressLevel.value,
      note: stressNote.value.trim() || null,
    });
    stressNote.value = '';
    startStressCooldown();
    await Promise.all([loadStressLogs(), loadStressTrend(), loadOverview()]);
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    stressSaving.value = false;
  }
}

function renderStressTrend() {
  if (!stressTrendChart.value || props.section !== 'stress') {
    return;
  }

  // 压力面板是 v-if 按板块挂载的：切走时图表 DOM 被销毁，切回时 div 是新建的。
  // 旧 echarts 实例还绑在已 detach 的 DOM 上，直接复用会画进看不见的画布（曲线空白、刷新才恢复），
  // 所以这里校验实例的宿主 DOM 是否还是当前这个 div，不是就丢弃重建。
  if (stressTrendChartInstance && stressTrendChartInstance.getDom() !== stressTrendChart.value) {
    stressTrendChartInstance.dispose();
    stressTrendChartInstance = undefined;
  }

  if (!stressTrendChartInstance) {
    stressTrendChartInstance = echarts.init(stressTrendChart.value);
  }

  stressTrendChartInstance.setOption({
    grid: { left: 40, right: 16, top: 26, bottom: 30 },
    tooltip: {
      trigger: 'axis',
      formatter: (params) => `${params[0].name}<br/>${params[0].marker}平均压力 ${params[0].value} 分`,
    },
    xAxis: {
      type: 'category',
      data: stressTrend.value.map((point) => point.logDate),
      axisLine: { lineStyle: { color: '#DCE7E1' } },
      axisTick: { show: false },
      axisLabel: { color: '#97A6A1', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: STRESS_MAX,
      interval: 2,
      axisLabel: { color: '#97A6A1', fontSize: 11, formatter: '{value} 分' },
      splitLine: { lineStyle: { color: '#EFF3F1', type: 'dashed' } },
    },
    series: [
      {
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2.5, color: '#2F6B58' },
        itemStyle: { color: '#2F6B58', borderColor: '#fff', borderWidth: 2 },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(47, 107, 88, 0.22)' },
              { offset: 1, color: 'rgba(47, 107, 88, 0.02)' },
            ],
          },
        },
        data: stressTrend.value.map((point) => point.averageLevel),
      },
    ],
  });
}

function resizeStressTrend() {
  stressTrendChartInstance?.resize();
}

watch(
  () => props.section,
  async (section) => {
    if (section === 'stress') {
      await nextTick();
      renderStressTrend();
    }
  },
);

onMounted(() => {
  loadAll();
  window.addEventListener('resize', resizeStressTrend);
});

onBeforeUnmount(() => {
  clearBreathTimer();
  clearMeditationTimer();
  if (messageTimerId) {
    clearTimeout(messageTimerId);
    messageTimerId = null;
  }
  if (stressCooldownTimerId) {
    clearInterval(stressCooldownTimerId);
    stressCooldownTimerId = null;
  }
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  window.removeEventListener('resize', resizeStressTrend);
  stressTrendChartInstance?.dispose();
  stressTrendChartInstance = undefined;
});
</script>

<template>
  <section class="content relax-page">
    <p v-if="loading" class="loading-state">正在加载放松数据...</p>
    <!-- 固定高度占位：提示出现/消失只在本行内淡入淡出，不再推挤下方内容 -->
    <div class="relax-notice" aria-live="polite">
      <Transition name="notice-fade">
        <p v-if="error" class="form-error">{{ error }}</p>
        <p v-else-if="message" class="success-message">{{ message }}</p>
      </Transition>
    </div>

    <!-- 统计卡片服务于呼吸/冥想/压力打卡；游戏页只放游戏本身，省掉这四张无关的卡片 -->
    <div class="relax-body">
    <div class="relax-main">

    <div v-if="section === 'breathe'" class="relax-panel">
      <div class="relax-panel-head">
        <Wind :size="20" />
        <div>
          <h3>4-7-8 呼吸放松</h3>
          <p>吸气 4 秒、屏息 7 秒、呼气 8 秒，跟着圆的节奏重复即可。</p>
        </div>
      </div>

      <div class="breath-stage">
        <div
          class="breath-circle"
          :class="{ active: breathing, 'phase-exhale': currentPhase.key === 'EXHALE' }"
          :style="{ '--breath-progress': breathProgress }"
        >
          <strong>{{ breathing ? currentPhase.label : '准备' }}</strong>
          <span>{{ breathing ? breathSecondsLeft : BREATH_PHASES[0].seconds }} 秒</span>
        </div>
        <div class="breath-meta">
          <span>已完成 {{ breathRounds }} 轮</span>
          <span>计时 {{ formatSeconds(breathElapsed) }}</span>
          <span v-if="breathing">{{ currentPhase.hint }}</span>
        </div>
      </div>

      <div class="relax-actions">
        <button v-if="!breathing" class="primary-button" type="button" @click="startBreathing">
          <Play :size="16" />开始呼吸练习
        </button>
        <button v-else class="primary-button" type="button" @click="stopBreathing(true)">
          <Square :size="16" />结束并记录
        </button>
        <button class="text-button" type="button" :disabled="!breathing" @click="stopBreathing(false)">
          <Pause :size="15" />放弃本次
        </button>
      </div>

      <div class="relax-history">
        <h4>最近练习</h4>
        <p v-if="!records.length" class="empty-state">还没有练习记录。</p>
        <ul v-else class="record-list">
          <li v-for="record in visibleRecords" :key="record.id">
            <span class="record-icon" :class="record.type === 'BREATHE' ? 'tone-teal' : 'tone-violet'">
              <Wind v-if="record.type === 'BREATHE'" :size="15" />
              <Moon v-else :size="15" />
            </span>
            <div class="record-meta">
              <b>{{ record.type === 'BREATHE' ? '呼吸放松' : '正念冥想' }}</b>
              <small>
                {{ formatSeconds(record.durationSeconds) }}<template v-if="record.rounds"> · {{ record.rounds }} 轮</template>
              </small>
            </div>
            <time>{{ formatRelative(record.createdAt) }}</time>
          </li>
        </ul>
      </div>
    </div>

    <div v-else-if="section === 'meditation'" class="relax-panel">
      <div class="relax-panel-head">
        <Moon :size="20" />
        <div>
          <h3>正念冥想引导</h3>
          <p>选择一段引导词，浏览器会用语音合成逐段朗读，无需下载音频。</p>
        </div>
      </div>

      <div class="meditation-grid">
        <article
          v-for="meditation in meditations"
          :key="meditation.id"
          class="meditation-card"
          :class="{ playing: playingMeditationId === meditation.id }"
        >
          <div class="meditation-card-head">
            <strong>{{ meditation.title }}</strong>
            <span>{{ meditation.minutes }} 分钟</span>
          </div>
          <p>{{ meditation.description }}</p>
          <button
            class="primary-button"
            type="button"
            @click="playMeditation(meditation)"
          >
            <template v-if="playingMeditationId === meditation.id">
              <Square :size="15" />结束并记录
            </template>
            <template v-else>
              <Play :size="15" />开始引导
            </template>
          </button>
        </article>
      </div>

      <Transition name="player-pop">
      <div v-if="currentMeditation" class="meditation-player">
        <span class="eyebrow">NOW PLAYING</span>
        <h4>{{ currentMeditation.title }}</h4>
        <p>{{ currentMeditationSegment }}</p>
        <small>已进行 {{ formatSeconds(meditationElapsed) }}，结束后会保存练习记录。</small>
      </div>
      </Transition>
    </div>

    <div v-else-if="section === 'stress'" class="relax-panel">
      <div class="relax-panel-head">
        <Gauge :size="20" />
        <div>
          <h3>压力打卡</h3>
          <p>给此刻的压力打分（1 分很轻松，10 分非常紧绷），不需要写长篇日记。</p>
        </div>
      </div>

      <form class="stress-form" @submit.prevent="submitStressLog">
        <label class="stress-level-field">
          <span class="stress-level-head">
            当前的压力
            <span class="stress-mood" :class="`tone-${stressMood(stressLevel).tone}`">
              {{ stressLevel }} 分 · {{ stressMood(stressLevel).text }}
            </span>
          </span>
          <input v-model.number="stressLevel" type="range" :min="STRESS_MIN" :max="STRESS_MAX" step="1" />
          <span class="stress-level-scale">
            <small>{{ STRESS_MIN }} 分 轻松</small>
            <small>{{ STRESS_MAX }} 分 紧绷</small>
          </span>
        </label>
        <label class="stress-note-field">
          <span>备注（可选，最多 200 字）</span>
          <textarea v-model="stressNote" maxlength="200" rows="3" placeholder="简单描述触发压力的事情..." />
        </label>
        <button class="primary-button" type="submit" :disabled="stressSaving || stressCooldown > 0">
          {{ stressSaving ? '记录中...' : stressCooldown > 0 ? `${stressCooldown} 秒后可再记录` : '记录这次压力' }}
        </button>
      </form>

      <div class="relax-history">
        <h4>近 30 天压力曲线</h4>
        <p v-if="!stressTrend.length" class="empty-state">还没有压力打卡，记录一次即可看到曲线。</p>
        <div v-else ref="stressTrendChart" class="stress-trend-chart"></div>
      </div>

      <div class="relax-history">
        <h4>最近打卡</h4>
        <p v-if="!stressLogs.length" class="empty-state">还没有打卡记录。</p>
        <ul v-else class="record-list">
          <li v-for="log in stressLogs" :key="log.id">
            <span class="stress-score" :class="`tone-${stressMood(log.level).tone}`">{{ log.level }} 分</span>
            <div class="record-meta">
              <b>{{ stressMood(log.level).text }}</b>
              <small>{{ log.note || '未填写备注' }}</small>
            </div>
            <time>{{ formatRelative(log.createdAt) }}</time>
          </li>
        </ul>
      </div>
    </div>

    <div v-else-if="section === 'games'" class="relax-panel">
      <div class="relax-panel-head">
        <Gamepad2 :size="20" />
        <div>
          <h3>游戏列表</h3>
          <p>挑一个小游戏玩几分钟。没有任务，没有输赢，想结束时点「退出游戏」就可以了。</p>
        </div>
      </div>

      <div class="game-grid">
        <article v-for="game in GAMES" :key="game.id" class="game-card">
          <span class="game-card-icon">
            <component :is="game.icon" :size="22" />
          </span>
          <div class="game-card-copy">
            <div class="game-card-title">
              <strong>{{ game.name }}</strong>
              <small>{{ game.tagline }}</small>
            </div>
            <p>{{ game.description }}</p>
          </div>
          <button class="primary-button" type="button" @click="openGame(game)">
            <Play :size="15" />
            开始游戏
          </button>
        </article>
      </div>
    </div>

    </div>
    <aside v-if="section !== 'games'" class="relax-aside">
      <div class="relax-aside-head">
        <h3>{{ section === 'stress' ? '压力数据' : '练习数据' }}</h3>
        <span v-if="section === 'stress'">本周平均 {{ weekAverageStressText }}</span>
        <span v-else>本周 {{ overview?.weekPracticeCount ?? 0 }} 次</span>
      </div>
      <div class="relax-stats">
        <div class="metric-grid">
          <!-- 每个板块只放与自己相关的数据：呼吸/冥想看练习量，压力打卡看压力水平 -->
          <template v-if="section === 'stress'">
            <article class="metric-card">
              <span class="metric-label">本周平均压力</span>
              <strong>{{ weekAverageStressText }}<small v-if="overview?.weekAverageStress != null">分</small></strong>
            </article>
            <article class="metric-card">
              <span class="metric-label">最近打卡</span>
              <strong v-if="overview?.latestStressLevel != null">{{ overview.latestStressLevel }}<small>分</small></strong>
              <strong v-else>—</strong>
              <small class="metric-foot">
                {{ overview?.latestStressAt ? formatRelative(overview.latestStressAt) : '还没有打卡记录' }}
              </small>
            </article>
          </template>
          <template v-else>
            <article class="metric-card">
              <span class="metric-label">本周练习</span>
              <strong>{{ overview?.weekPracticeCount ?? 0 }}<small>次</small></strong>
            </article>
            <article class="metric-card">
              <span class="metric-label">累计练习</span>
              <strong>{{ overview?.totalPracticeCount ?? 0 }}<small>次</small></strong>
            </article>
          </template>
        </div>
      </div>
    </aside>
    </div>

    <!--
      游戏弹窗：遮罩刻意不绑 click.self，点旁边空白处不会退出，只能点「退出游戏」或按 ESC。
      GameModal 内部 Teleport 到 body，并给背景加上 inert。
    -->
    <GameModal v-if="activeGame" :game="activeGame" @close="exitGame" />
  </section>
</template>
