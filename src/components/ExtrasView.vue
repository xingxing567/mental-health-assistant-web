<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';
import {
  Bookmark,
  Check,
  Compass,
  GitCompare,
  Search,
  Sparkles,
  Star,
  StarOff,
  Trash2,
} from 'lucide-vue-next';
import { formatDateTime } from '../utils/dateTime';
import { assessmentApi, chatApi } from '../api/modules';
import ListPager from './ListPager.vue';
import { useClientPager } from '../utils/useClientPager';

const props = defineProps({
  section: { type: String, default: 'compare' },
});

const emit = defineEmits(['start-scale', 'notify']);

const MESSAGE_PAGE_SIZE = 10;

const scales = ref([]);
const favoriteScales = ref([]);
const recommendations = ref([]);
const comparisons = ref([]);
const selectedScaleId = ref('');
const loading = ref(false);
const error = ref('');

const favoriteMessages = ref([]);
const messageKeyword = ref('');
const messagePage = ref(0);
const messageTotal = ref(0);
const messageTotalPages = ref(0);
const messagesLoading = ref(false);

/** 收藏量表卡片按 6 份/页展示；全部量表/历次记录在右栏与记录区内部滚动。 */
const FAVORITE_PAGE_SIZE = 6;
const {
  items: pagedFavoriteScales,
  page: favoritePage,
  totalPages: favoriteTotalPages,
  go: goFavoritePage,
} = useClientPager(computed(() => favoriteScales.value), FAVORITE_PAGE_SIZE);

const compareChart = ref(null);
let compareChartInstance;
let loadSeq = 0;

const selectedScale = computed(() => scales.value
  .find((scale) => String(scale.id) === String(selectedScaleId.value)) || null);

/** 历次记录：接口按 createdAt 升序返回，列表要按时间倒序展示。 */
const compareRows = computed(() => [...comparisons.value].reverse());

const compareStats = computed(() => {
  const list = comparisons.value || [];
  if (!list.length) {
    return null;
  }

  const latest = list[list.length - 1];
  const previous = list.length > 1 ? list[list.length - 2] : null;
  const latestScore = Number(latest.standardScore);
  const previousScore = previous ? Number(previous.standardScore) : null;

  let deltaText = '';
  if (previous && Number.isFinite(latestScore) && Number.isFinite(previousScore)) {
    const diff = latestScore - previousScore;
    deltaText = Math.abs(diff) < 0.05
      ? '持平'
      : `${diff > 0 ? '↑' : '↓'} ${Math.abs(diff).toFixed(1)}`;
  }

  const scores = list
    .map((item) => Number(item.standardScore))
    .filter((score) => Number.isFinite(score));
  const maxScore = scores.length ? Math.max(...scores) : null;
  const minScore = scores.length ? Math.min(...scores) : null;
  // 并列最高/最低时取最近一次，副标题与列表里最近的那条对应
  const pickLatestWithScore = (target) => target === null
    ? null
    : [...list].reverse().find((item) => Number(item.standardScore) === target) || null;
  const maxItem = pickLatestWithScore(maxScore);
  const minItem = pickLatestWithScore(minScore);
  const metaOf = (item) => (item
    ? `${shortDate(item.createdAt)}${item.rangeDescription ? ` · ${gradeLabel(item.rangeDescription)}` : ''}`
    : '');

  return {
    latestScore: scoreText(latest.standardScore),
    deltaText,
    previousDate: previous ? shortDate(previous.createdAt) : '',
    count: list.length,
    rangeStart: shortDate(list[0].createdAt),
    maxScore: scoreText(maxScore),
    maxMeta: metaOf(maxItem),
    minScore: scoreText(minScore),
    minMeta: metaOf(minItem),
  };
});

const pad2 = (value) => String(value).padStart(2, '0');

function parseDate(value) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function shortDate(value) {
  const date = parseDate(value);
  if (!date) {
    return '—';
  }
  const monthDay = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  return date.getFullYear() === new Date().getFullYear()
    ? monthDay
    : `${date.getFullYear()}-${monthDay}`;
}

function axisDate(value) {
  const date = parseDate(value);
  return date ? `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` : '';
}

function shortTime(value) {
  const date = parseDate(value);
  return date ? `${pad2(date.getHours())}:${pad2(date.getMinutes())}` : '';
}

function scoreText(value) {
  const score = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(score)
    ? '—'
    : score.toFixed(1);
}

function barWidth(value) {
  const score = Number(value);
  return Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
}

/** 后端 rangeDescription 是整句（「情绪状态总体平稳，结果仅供参考，不构成诊断」），
    pill 只放短标签，完整原句挂 title。短等级（正常/轻度…）原样保留。 */
function gradeLabel(label) {
  const text = String(label || '').trim();
  if (!text) {
    return '—';
  }
  if (text.includes('平稳')) {
    return '平稳';
  }
  if (text.includes('波动')) {
    return '波动';
  }
  const head = text.split(/[，,。；;]/)[0].trim();
  return head.length > 6 ? `${head.slice(0, 6)}…` : (head || '—');
}

/** 等级文案映射到配色档位；未知文案退到中性灰（不带修饰类）。 */
function gradeClass(label) {
  const text = String(label || '');
  if (!text) {
    return '';
  }
  if (text.includes('平稳')) {
    return 'ok';
  }
  if (text.includes('波动')) {
    return 'mild';
  }
  if (text.includes('重')) {
    return 'high';
  }
  if (text.includes('中')) {
    return 'mid';
  }
  if (text.includes('轻')) {
    return 'mild';
  }
  if (text.includes('正常') || text.includes('无') || text.includes('良好')) {
    return 'ok';
  }
  return '';
}

/** 推荐理由目前只有「偏高建议复测」和「尚未测评过」两类，顺手给出短标签。 */
function recKind(reason) {
  return String(reason || '').includes('尚未') ? '补充了解' : '建议复测';
}

async function loadScales() {
  scales.value = await assessmentApi.scales() || [];
  if (!selectedScaleId.value && scales.value.length) {
    selectedScaleId.value = scales.value[0].id;
  }
}

async function loadFavoriteScales() {
  favoriteScales.value = await assessmentApi.favorites() || [];
}

async function loadRecommendations() {
  recommendations.value = await assessmentApi.recommendations() || [];
}

async function loadComparisons() {
  if (!selectedScaleId.value) {
    comparisons.value = [];
    return;
  }

  comparisons.value = await assessmentApi.scaleHistory(selectedScaleId.value) || [];
}

async function loadFavoriteMessages(page = 0) {
  messagesLoading.value = true;
  try {
    const result = await chatApi.favorites({
      page,
      size: MESSAGE_PAGE_SIZE,
      keyword: messageKeyword.value.trim(),
    });
    favoriteMessages.value = result.items || [];
    messagePage.value = result.page || 0;
    messageTotal.value = result.total || 0;
    messageTotalPages.value = result.totalPages || 0;
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    messagesLoading.value = false;
  }
}

async function loadSection() {
  const seq = ++loadSeq;
  const section = props.section;
  loading.value = true;
  error.value = '';

  try {
    if (section === 'compare') {
      await loadScales();
      await loadComparisons();
    }
    if (section === 'favorites') {
      await Promise.all([loadScales(), loadFavoriteScales()]);
    }
    if (section === 'recommend') {
      await loadRecommendations();
    }
    if (section === 'messages') {
      await loadFavoriteMessages(0);
    }
  } catch (requestError) {
    if (seq === loadSeq) {
      error.value = requestError.message;
    }
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
    }
  }

  // 图表 div 在 v-if="!loading" 之后才挂载，等 loading 落回 false 再渲染
  if (seq === loadSeq && section === 'compare' && props.section === 'compare') {
    await nextTick();
    renderCompareChart();
  }
}

async function changeCompareScale() {
  error.value = '';
  try {
    await loadComparisons();
    if (props.section === 'compare') {
      await nextTick();
      renderCompareChart();
    }
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function selectCompareScale(scaleId) {
  if (String(scaleId) === String(selectedScaleId.value)) {
    return;
  }
  selectedScaleId.value = scaleId;
  await changeCompareScale();
}

async function updateScaleFavorite(scaleId, favorite) {
  error.value = '';
  try {
    await assessmentApi.updateFavorite(scaleId, favorite);
    await Promise.all([loadFavoriteScales(), loadScales(), loadRecommendations()]);
    emit('notify', favorite ? '已加入收藏' : '已取消收藏');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

async function removeFavoriteMessage(messageId) {
  error.value = '';
  try {
    await chatApi.removeFavorite(messageId);
    await loadFavoriteMessages(messagePage.value);
    emit('notify', '已取消收藏');
  } catch (requestError) {
    error.value = requestError.message;
  }
}

function searchFavoriteMessages() {
  loadFavoriteMessages(0);
}

function changeMessagePage(page) {
  if (page < 0 || (messageTotalPages.value && page >= messageTotalPages.value)) {
    return;
  }
  loadFavoriteMessages(page);
}

function disposeCompareChart() {
  if (compareChartInstance) {
    compareChartInstance.dispose();
    compareChartInstance = undefined;
  }
}

function renderCompareChart() {
  if (!compareChart.value || props.section !== 'compare' || !comparisons.value.length) {
    return;
  }

  // 其他子页会销毁 compare 面板的 DOM；旧实例可能仍绑在已 detach 的画布上，
  // 复用会画进看不见的 canvas（曲线空白、刷新才恢复），宿主 div 变了就丢弃重建。
  if (compareChartInstance && compareChartInstance.getDom() !== compareChart.value) {
    disposeCompareChart();
  }
  if (!compareChartInstance) {
    compareChartInstance = echarts.init(compareChart.value);
  }

  // 后端 scaleHistory 按 createdAt 升序返回：横轴直接用（左旧右新）；
  // 之前这里多 reverse 了一次，曲线和日期轴是倒着画的。
  const points = comparisons.value;
  const labels = points.map((point) => axisDate(point.createdAt));
  const values = points.map((point) => {
    const score = Number(point.standardScore);
    return Number.isFinite(score) ? score : null;
  });
  const finite = values.filter((value) => Number.isFinite(value));
  let low = finite.length ? Math.min(...finite) : 0;
  let high = finite.length ? Math.max(...finite) : 100;
  if (low === high) {
    low = Math.max(0, low - 5);
    high = Math.min(100, high + 5);
  }
  const yMin = Math.max(0, Math.floor((low - 6) / 10) * 10);
  const yMax = Math.min(100, Math.ceil((high + 6) / 10) * 10);
  const yInterval = yMax - yMin <= 60 ? 10 : 20;

  const series = {
    type: 'line',
    smooth: true,
    symbol: 'circle',
    symbolSize: 7,
    lineStyle: { width: 2.2, color: '#2F6B58' },
    itemStyle: { color: '#2F6B58', borderColor: '#fff', borderWidth: 2 },
    areaStyle: {
      color: {
        type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [
          { offset: 0, color: 'rgba(47, 107, 88, 0.18)' },
          { offset: 1, color: 'rgba(47, 107, 88, 0)' },
        ],
      },
    },
    data: values,
  };

  if (finite.length) {
    series.markLine = {
      silent: true,
      symbol: 'none',
      lineStyle: { color: '#B08644', type: 'dashed', opacity: 0.55, width: 1 },
      label: {
        show: true,
        position: 'insideEndTop',
        color: '#B08644',
        fontSize: 10.5,
        formatter: (params) => {
          const average = Number(params.value);
          return Number.isFinite(average) ? `平均 ${average.toFixed(1)}` : '';
        },
      },
      data: [{ type: 'average' }],
    };
  }

  compareChartInstance.setOption({
    animationDuration: 400,
    grid: { left: 40, right: 16, top: 26, bottom: 26 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#23473F',
      borderWidth: 0,
      padding: [8, 12],
      textStyle: { color: '#fff', fontSize: 12 },
      axisPointer: { type: 'line', lineStyle: { color: '#CFE0D8' } },
      formatter: (params) => {
        const first = params && params[0];
        if (!first) {
          return '';
        }
        const item = points[first.dataIndex] || {};
        const parts = [`标准分 ${scoreText(item.standardScore)}`];
        if (item.rangeDescription) {
          parts.push(gradeLabel(item.rangeDescription));
        }
        if (item.totalScore !== null && item.totalScore !== undefined) {
          parts.push(`总分 ${item.totalScore}`);
        }
        return `${first.axisValue}<br/>${parts.join(' · ')}`;
      },
    },
    xAxis: {
      type: 'category',
      data: labels,
      boundaryGap: false,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#97A6A1', fontSize: 10.5, margin: 12 },
    },
    yAxis: {
      type: 'value',
      min: yMin,
      max: yMax,
      interval: yInterval,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: '#EFF3F1' } },
      axisLabel: { color: '#97A6A1', fontSize: 10.5 },
    },
    series: [series],
  }, true);
}

function resizeCompareChart() {
  compareChartInstance?.resize();
}

watch(
  () => props.section,
  (section, previous) => {
    if (previous === 'compare' && section !== 'compare') {
      disposeCompareChart();
    }
    loadSection();
  },
);

onMounted(() => {
  loadSection();
  window.addEventListener('resize', resizeCompareChart);
});

onBeforeUnmount(() => {
  loadSeq += 1;
  window.removeEventListener('resize', resizeCompareChart);
  disposeCompareChart();
});
</script>

<template>
  <section class="content extras-page">
    <!-- ===== 测评结果对比 ===== -->
    <template v-if="section === 'compare'">
      <div class="ex-head">
        <div>
          <h2>测评结果对比</h2>
          <p>选择一份量表，查看历次标准分的变化趋势。</p>
        </div>
        <span v-if="!loading" class="ex-meta">{{ comparisons.length ? `共 ${comparisons.length} 次测评记录` : '暂无记录' }}</span>
      </div>
      <p v-if="error" class="ex-error">{{ error }}</p>
      <p v-if="loading" class="ex-loading">正在加载对比数据...</p>
      <div v-else class="ex-grid">
        <div class="ex-main">
          <template v-if="comparisons.length && compareStats">
            <section class="ex-card trend-card">
              <div class="trend-head">
                <div class="trend-title">
                  <b>{{ selectedScale?.name || '当前量表' }}</b>
                  <span v-if="selectedScale?.applicableScene" class="ex-pill ex-pill-brand">{{ selectedScale.applicableScene }}</span>
                </div>
                <div class="trend-legend"><i></i>标准分（0–100）</div>
              </div>
              <div class="stat-strip">
                <div class="stat">
                  <span class="stat-label">最近标准分</span>
                  <div class="stat-val">
                    <b>{{ compareStats.latestScore }}</b>
                    <span v-if="compareStats.deltaText" class="delta">{{ compareStats.deltaText }}</span>
                  </div>
                  <span class="stat-sub">{{ compareStats.deltaText ? `较上次 · ${compareStats.previousDate}` : '首次测评记录' }}</span>
                </div>
                <div class="stat">
                  <span class="stat-label">测评次数</span>
                  <div class="stat-val"><b>{{ compareStats.count }}</b><em>次</em></div>
                  <span class="stat-sub">{{ compareStats.rangeStart }} 至今</span>
                </div>
                <div class="stat">
                  <span class="stat-label">最高标准分</span>
                  <div class="stat-val"><b>{{ compareStats.maxScore }}</b></div>
                  <span class="stat-sub">{{ compareStats.maxMeta }}</span>
                </div>
                <div class="stat">
                  <span class="stat-label">最低标准分</span>
                  <div class="stat-val"><b>{{ compareStats.minScore }}</b></div>
                  <span class="stat-sub">{{ compareStats.minMeta }}</span>
                </div>
              </div>
              <div ref="compareChart" class="ex-chart" role="img" aria-label="标准分趋势图"></div>
            </section>

            <section class="ex-card history-card">
              <div class="card-head-row">
                <b>历次记录</b>
                <span>按时间倒序 · {{ comparisons.length }} 条</span>
              </div>
              <div class="h-cols">
                <span>时间</span>
                <span>标准分（0–100）</span>
                <span>总分</span>
                <span>等级</span>
              </div>
              <div class="h-rows">
                <div v-for="item in compareRows" :key="item.resultId" class="h-row">
                  <div class="h-date">
                    <b>{{ shortDate(item.createdAt) }}</b>
                    <small>{{ shortTime(item.createdAt) }}</small>
                  </div>
                  <div class="bar-cell">
                    <div class="bar-track"><i :style="{ width: `${barWidth(item.standardScore)}%` }"></i></div>
                    <b>{{ scoreText(item.standardScore) }}</b>
                  </div>
                  <span class="h-total">总分 {{ item.totalScore ?? '—' }}</span>
                  <span class="ex-grade" :class="gradeClass(item.rangeDescription)" :title="item.rangeDescription || ''">{{ gradeLabel(item.rangeDescription) }}</span>
                </div>
              </div>
            </section>
          </template>

          <div v-else class="ex-card ex-empty">
            <span class="ex-empty-ico"><GitCompare :size="20" /></span>
            <b>{{ selectedScale ? '这份量表还没有测评记录' : '暂无可对比的量表' }}</b>
            <p>{{ selectedScale ? '完成一次测评后，这里会显示标准分趋势与历次记录。' : '量表发布后即可选择并查看历次测评记录。' }}</p>
            <button
              v-if="selectedScale"
              class="btn-primary-pill"
              type="button"
              @click="emit('start-scale', selectedScale.id)"
            >
              去测评
            </button>
          </div>
        </div>

        <aside class="ex-aside">
          <section class="ex-card select-card">
            <div class="card-head-row">
              <b>选择量表</b>
              <span>{{ scales.length }} 份</span>
            </div>
            <ul v-if="scales.length" class="scale-options">
              <li v-for="scale in scales" :key="scale.id">
                <button
                  class="scale-option"
                  :class="{ on: String(scale.id) === String(selectedScaleId) }"
                  type="button"
                  :aria-pressed="String(scale.id) === String(selectedScaleId)"
                  @click="selectCompareScale(scale.id)"
                >
                  <span class="opt-copy">
                    <b>{{ scale.name }}</b>
                    <small v-if="scale.applicableScene">{{ scale.applicableScene }}</small>
                  </span>
                  <span v-if="String(scale.id) === String(selectedScaleId)" class="opt-check">
                    <Check :size="12" />
                  </span>
                </button>
              </li>
            </ul>
            <p v-else class="ex-side-empty">暂无可选量表。</p>
          </section>

          <section v-if="selectedScale" class="ex-card scale-info">
            <span class="ex-eyebrow">当前量表</span>
            <p>{{ selectedScale.description || '这份量表暂时没有简介。' }}</p>
            <div class="info-meta">
              <span v-if="selectedScale.applicableScene" class="ex-pill">{{ selectedScale.applicableScene }}</span>
              <button class="btn-soft-pill" type="button" @click="emit('start-scale', selectedScale.id)">
                去测评 →
              </button>
            </div>
          </section>

          <div class="ex-note">标准分把量表原始分折算到 0–100 的同一刻度，便于纵向对比。分数变化只反映近期状态，不等于诊断。</div>
        </aside>
      </div>
    </template>

    <!-- ===== 测评收藏 ===== -->
    <template v-else-if="section === 'favorites'">
      <div class="ex-head">
        <div>
          <h2>测评收藏</h2>
          <p>收藏感兴趣的量表，下次不必再翻列表。</p>
        </div>
        <span v-if="!loading" class="ex-meta">已收藏 {{ favoriteScales.length }} / {{ scales.length }} 份</span>
      </div>
      <p v-if="error" class="ex-error">{{ error }}</p>
      <p v-if="loading" class="ex-loading">正在加载收藏数据...</p>
      <div v-else class="ex-grid">
        <div class="ex-main">
          <template v-if="favoriteScales.length">
            <div class="ex-sec-label">
              <b>我的收藏</b>
              <span>{{ favoriteScales.length }} 份</span>
            </div>
            <div class="fav-grid">
              <article v-for="(scale, index) in pagedFavoriteScales" :key="scale.scaleId" class="ex-card fav-card">
                <div class="fav-head">
                  <span class="ex-eyebrow">SCALE {{ String(favoritePage * FAVORITE_PAGE_SIZE + index + 1).padStart(2, '0') }}</span>
                  <span class="fav-badge"><Star :size="16" fill="currentColor" /></span>
                </div>
                <h3>{{ scale.name }}</h3>
                <p>{{ scale.description || '暂无简介。' }}</p>
                <div class="fav-meta">
                  <span v-if="scale.applicableScene" class="ex-pill">{{ scale.applicableScene }}</span>
                </div>
                <div class="fav-actions">
                  <button class="btn-primary-pill" type="button" @click="emit('start-scale', scale.scaleId)">
                    去测评
                  </button>
                  <button class="btn-ghost-pill" type="button" @click="updateScaleFavorite(scale.scaleId, false)">
                    取消收藏
                  </button>
                </div>
              </article>
            </div>
            <ListPager
              :page="favoritePage"
              :total-pages="favoriteTotalPages"
              :total="favoriteScales.length"
              unit="份收藏"
              @change="goFavoritePage"
            />
          </template>

          <div v-else class="ex-card ex-empty">
            <span class="ex-empty-ico"><Star :size="20" /></span>
            <b>还没有收藏量表</b>
            <p>在右侧「全部量表」里点击收藏，下次可直接从这里开始测评。</p>
          </div>
        </div>

        <aside class="ex-aside">
          <section class="ex-card all-card">
            <div class="card-head-row">
              <b>全部量表</b>
              <span>{{ scales.length }} 份</span>
            </div>
            <ul v-if="scales.length" class="all-list">
              <li v-for="scale in scales" :key="scale.id" class="all-row" :class="{ on: scale.favorited }">
                <div class="all-copy">
                  <b>{{ scale.name }}</b>
                  <small v-if="scale.applicableScene">{{ scale.applicableScene }}</small>
                </div>
                <button
                  class="mini-btn"
                  :class="scale.favorited ? 'remove' : 'add'"
                  type="button"
                  @click="updateScaleFavorite(scale.id, !scale.favorited)"
                >
                  <StarOff v-if="scale.favorited" :size="12" />
                  <Star v-else :size="12" />
                  {{ scale.favorited ? '取消收藏' : '收藏' }}
                </button>
              </li>
            </ul>
            <p v-else class="ex-side-empty">暂无量表。</p>
          </section>

          <div class="ex-note">取消收藏只影响这里的快捷入口，已完成的测评结果与对比记录不会受影响。</div>
        </aside>
      </div>
    </template>

    <!-- ===== 量表推荐 ===== -->
    <template v-else-if="section === 'recommend'">
      <div class="ex-head">
        <div>
          <h2>量表推荐</h2>
          <p>根据你的测评记录排序，供自我了解参考。</p>
        </div>
        <span v-if="!loading && recommendations.length" class="ex-meta">{{ recommendations.length }} 份推荐</span>
      </div>
      <p v-if="error" class="ex-error">{{ error }}</p>
      <p v-if="loading" class="ex-loading">正在加载推荐数据...</p>
      <div v-else class="ex-grid">
        <div class="ex-main">
          <div v-if="recommendations.length" class="rec-list">
            <article
              v-for="(item, index) in recommendations"
              :key="item.scaleId"
              class="ex-card rec-card"
              :class="{ top: index === 0 }"
            >
              <div class="rec-rank">{{ String(index + 1).padStart(2, '0') }}</div>
              <div class="rec-body">
                <div class="rec-title">
                  <h3>{{ item.name }}</h3>
                  <span class="ex-pill" :class="{ 'ex-pill-brand': index === 0 }">{{ recKind(item.reason) }}</span>
                </div>
                <p class="rec-desc">{{ item.description || '暂无简介。' }}</p>
                <div class="reason">
                  <span class="tag"><Sparkles :size="12" />推荐理由</span>
                  <span>{{ item.reason }}</span>
                </div>
              </div>
              <button class="btn-primary-pill" type="button" @click="emit('start-scale', item.scaleId)">
                去测评
              </button>
            </article>
          </div>

          <div v-else class="ex-card ex-empty">
            <span class="ex-empty-ico"><Compass :size="20" /></span>
            <b>暂无可推荐的量表</b>
            <p>完成一次心理测评后，这里会按结果给出复测提醒与补充建议。</p>
          </div>
        </div>

        <aside class="ex-aside">
          <section class="ex-card rationale">
            <span class="ex-eyebrow">推荐依据</span>
            <div class="step">
              <b class="step-no">01</b>
              <div>
                <b>复测提醒</b>
                <p>最近一次标准分偏高的量表，建议隔段时间复测，观察变化。</p>
              </div>
            </div>
            <div class="step">
              <b class="step-no">02</b>
              <div>
                <b>补充了解</b>
                <p>还没有测评过的量表，作为补充了解。</p>
              </div>
            </div>
            <div class="step">
              <b class="step-no">03</b>
              <div>
                <b>排序规则</b>
                <p>复测提醒在前、补充了解在后，最多展示 5 份。</p>
              </div>
            </div>
          </section>

          <div class="ex-note">推荐仅根据测评记录按规则排序，不构成诊断或医疗建议。如有持续的强烈困扰，请及时寻求专业帮助。</div>
        </aside>
      </div>
    </template>

    <!-- ===== 消息收藏 ===== -->
    <template v-else-if="section === 'messages'">
      <div class="ex-head">
        <div>
          <h2>消息收藏</h2>
          <p>集中查看收藏过的 AI 回复，最多保留最近 50 条一页。</p>
        </div>
        <span v-if="!loading" class="ex-meta">共 {{ messageTotal }} 条</span>
      </div>
      <p v-if="error" class="ex-error">{{ error }}</p>
      <p v-if="loading" class="ex-loading">正在加载收藏消息...</p>
      <div v-else class="ex-grid">
        <div class="ex-main">
          <form class="ex-card searchbar" @submit.prevent="searchFavoriteMessages">
            <Search :size="15" class="search-ico" />
            <input
              v-model="messageKeyword"
              type="search"
              placeholder="按关键字搜索收藏内容"
              aria-label="按关键字搜索收藏内容"
            />
            <button class="btn-primary-pill" type="submit">搜索</button>
          </form>

          <p v-if="messagesLoading" class="ex-loading">正在加载收藏消息...</p>
          <div v-else-if="!favoriteMessages.length" class="ex-card ex-empty">
            <span class="ex-empty-ico"><Bookmark :size="20" /></span>
            <b>{{ messageKeyword.trim() ? '没有找到匹配的收藏内容' : '还没有收藏消息' }}</b>
            <p>{{ messageKeyword.trim() ? '换个关键字再试试，或清空搜索查看全部收藏。' : '在对话里点击 AI 回复下方的收藏按钮，收藏内容会出现在这里。' }}</p>
          </div>
          <template v-else>
            <div class="msg-list">
              <article v-for="message in favoriteMessages" :key="message.id" class="ex-card msg-card">
                <span class="msg-ico"><Bookmark :size="14" /></span>
                <div class="msg-main">
                  <p class="msg-text">{{ message.content }}</p>
                  <div class="msg-meta">
                    <span class="msg-time">{{ formatDateTime(message.createdAt) }}</span>
                    <button class="btn-remove" type="button" @click="removeFavoriteMessage(message.id)">
                      <Trash2 :size="12" />取消收藏
                    </button>
                  </div>
                </div>
              </article>
            </div>

            <div v-if="messageTotalPages > 1" class="pager">
              <button
                class="pager-btn"
                :class="{ off: messagePage <= 0 }"
                type="button"
                :disabled="messagePage <= 0"
                @click="changeMessagePage(messagePage - 1)"
              >
                ← 上一页
              </button>
              <span class="pager-info">第 {{ messagePage + 1 }} / {{ messageTotalPages }} 页 · 共 {{ messageTotal }} 条</span>
              <button
                class="pager-btn"
                :class="{ off: messagePage >= messageTotalPages - 1 }"
                type="button"
                :disabled="messagePage >= messageTotalPages - 1"
                @click="changeMessagePage(messagePage + 1)"
              >
                下一页 →
              </button>
            </div>
          </template>
        </div>

        <aside class="ex-aside">
          <section class="ex-card overview">
            <div class="ov-main">
              <b>{{ messageTotal }}</b>
              <div>
                <span>条收藏</span>
                <small>来自对话中的 AI 回复</small>
              </div>
            </div>
            <div class="ov-row"><span>本页显示</span><b>{{ favoriteMessages.length }} 条</b></div>
            <div class="ov-row"><span>当前页</span><b>{{ messagePage + 1 }} / {{ Math.max(messageTotalPages, 1) }}</b></div>
          </section>

          <div class="ex-note">在对话页面点击 AI 回复旁的收藏图标，就会出现在这里；搜索按内容关键字匹配。</div>
        </aside>
      </div>
    </template>
  </section>
</template>
