<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ChevronDown, X } from 'lucide-vue-next';
import { formatDateTime } from '../utils/dateTime';

const props = defineProps({
  /** 当前时间范围内的日记（服务端分页） */
  entries: { type: Array, required: true },
  trend: { type: Array, required: true },
  /** 当前选中的预设：TODAY / YESTERDAY / LAST_24H / LAST_7 / LAST_14 / LAST_30 / THIS_MONTH / LAST_MONTH / CUSTOM */
  preset: { type: String, default: 'LAST_7' },
  /** 实际用于查询的起止日期，自定义时由用户填 */
  startDate: { type: String, default: '' },
  endDate: { type: String, default: '' },
  entriesLoading: { type: Boolean, default: false },
  analysisLoading: { type: Boolean, default: false },
  page: { type: Number, default: 0 },
  totalPages: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
});
const emit = defineEmits([
  'create',
  'delete',
  'analyze',
  'update',
  'range-change',
  'page',
]);

const PRESETS = [
  { value: 'TODAY', label: '今天' },
  { value: 'YESTERDAY', label: '昨天' },
  { value: 'LAST_24H', label: '近 24 小时' },
  { value: 'LAST_7', label: '近 7 天' },
  { value: 'LAST_14', label: '近 14 天' },
  { value: 'LAST_30', label: '近 30 天' },
  { value: 'THIS_MONTH', label: '本月' },
  { value: 'LAST_MONTH', label: '上月' },
];

const rangeOpen = ref(false);
const rangePickerRef = ref(null);
const customStart = ref(props.startDate || '');
const customEnd = ref(props.endDate || '');

/** 点面板以外的地方关闭。绑在 document 上，所以要先确认点击没落在 picker 里。 */
function handleClickOutside(event) {
  if (rangeOpen.value && rangePickerRef.value && !rangePickerRef.value.contains(event.target)) {
    rangeOpen.value = false;
  }
}

onMounted(() => document.addEventListener('click', handleClickOutside));
onBeforeUnmount(() => document.removeEventListener('click', handleClickOutside));

const currentPresetLabel = computed(() => {
  const hit = PRESETS.find((item) => item.value === props.preset);
  return hit ? hit.label : '自定义';
});

const emptyHint = computed(() => `${currentPresetLabel.value}还没有记录。`);

function pickPreset(value) {
  rangeOpen.value = false;
  emit('range-change', { preset: value });
}

function applyCustom() {
  if (!customStart.value || !customEnd.value || customStart.value > customEnd.value) {
    return;
  }
  rangeOpen.value = false;
  emit('range-change', {
    preset: 'CUSTOM',
    start: customStart.value,
    end: customEnd.value,
  });
}
const content = ref('');
const emotion = ref('CALM');
const selectedDiary = ref(null);
const editing = ref(false);
const editContent = ref('');
const editEmotion = ref('CALM');
const emotionLabels = {
  HAPPY: '☀️ 开心',
  CALM: '🌿 平静',
  STRESSED: '⚡ 压力大',
  ANXIOUS: '🌪️ 焦虑',
  LOW: '🌧️ 低落',
};

function submit() {
  if (!content.value.trim()) return;
  // 草稿不在这里清空：保存失败时保留用户写的内容，成功后由父组件调 clearDraft。
  emit('create', { content: content.value.trim(), emotion: emotion.value });
}

/** 保存成功后清空草稿，由父组件调用。 */
function clearDraft() {
  content.value = '';
}

defineExpose({ clearDraft });

function displayEmotion(value) {
  return emotionLabels[value] || value || '未记录';
}

/** 情绪高低映射成柱子高度：越正面越高。只用于视觉分层，不是量表得分。 */
const MOOD_HEIGHT = {
  HAPPY: '100%',
  CALM: '72%',
  STRESSED: '48%',
  ANXIOUS: '34%',
  LOW: '20%',
};

function moodHeight(emotion) {
  return MOOD_HEIGHT[emotion] || '40%';
}

/** 聚合后一天一根柱：≤10 根全显，更多时抽稀到 ~8 个标签，首尾必显 */
function showDateLabel(index) {
  const total = props.trend.length;
  if (total <= 10) return true;
  const step = Math.ceil(total / 8);
  return index % step === 0 || index === total - 1;
}

/** "2026-12-13" → "12-13" */
function shortDate(value) {
  return String(value ?? '').slice(5, 10);
}

function openDiary(diary) {
  selectedDiary.value = diary;
  editing.value = false;
}

function startEdit() {
  editContent.value = selectedDiary.value.content;
  editEmotion.value = selectedDiary.value.emotion;
  editing.value = true;
}

function saveEdit() {
  if (!editContent.value.trim()) return;
  emit('update', selectedDiary.value, {
    content: editContent.value.trim(),
    emotion: editEmotion.value,
  });
  selectedDiary.value = {
    ...selectedDiary.value,
    content: editContent.value.trim(),
    emotion: editEmotion.value,
  };
  editing.value = false;
}
</script>

<template>
  <section class="content diary-page">
    <div class="section-title diary-heading">
      <div>
        <h2>情绪日记</h2>
        <p>留下一点时间，记录此刻的自己。</p>
      </div>
    </div>

    <form class="diary-composer" @submit.prevent="submit">
      <div class="diary-composer-head">
        <div>
          <h3>记录今天的感受</h3>
        </div>
        <span class="diary-count">{{ content.length }} / 10000</span>
      </div>
      <label class="diary-field">
        <span>日记内容</span>
        <textarea v-model="content" rows="6" maxlength="10000" placeholder="记录此刻的感受..." />
      </label>
      <label class="diary-field diary-emotion-field">
        <span>此刻的情绪</span>
        <select v-model="emotion">
          <option value="HAPPY">☀️ 开心</option>
          <option value="CALM">🌿 平静</option>
          <option value="STRESSED">⚡ 压力大</option>
          <option value="ANXIOUS">🌪️ 焦虑</option>
          <option value="LOW">🌧️ 低落</option>
        </select>
      </label>
      <div class="diary-actions">
        <span>内容仅用于你的个人记录与情绪分析。</span>
        <button class="primary-button" type="submit">保存日记</button>
      </div>
    </form>

    <section class="diary-section diary-history">
      <div class="diary-section-head">
        <div>
          <h3>我的日记</h3>
        </div>
        <span>{{ total }} 条记录</span>
      </div>

      <div class="diary-range-bar">
        <span class="range-label">时间范围：</span>
        <div ref="rangePickerRef" class="range-picker">
          <button class="range-trigger" type="button" @click="rangeOpen = !rangeOpen">
            {{ currentPresetLabel }}
            <ChevronDown
              :size="14"
              class="range-chevron"
              :class="{ 'is-open': rangeOpen }"
            />
          </button>
          <Transition name="range-panel">
            <div v-if="rangeOpen" class="range-panel">
              <div class="range-options">
                <button
                  v-for="option in PRESETS"
                  :key="option.value"
                  class="range-option"
                  :class="{ active: props.preset === option.value }"
                  type="button"
                  @click="pickPreset(option.value)"
                >
                  {{ option.label }}
                </button>
              </div>
              <div class="range-custom">
                <label>
                  开始日期
                  <input v-model="customStart" type="date" />
                </label>
                <span class="range-arrow">→</span>
                <label>
                  结束日期
                  <input v-model="customEnd" type="date" />
                </label>
              </div>
              <div class="range-apply">
                <button class="primary-button" type="button" @click="applyCustom">查询</button>
              </div>
            </div>
          </Transition>
        </div>
        <span v-if="props.preset === 'CUSTOM'" class="range-current">
          {{ props.startDate }} ~ {{ props.endDate }}
        </span>
      </div>

      <div v-if="entriesLoading" class="loading-state">加载中...</div>
      <div v-else class="diary-entry-list">
        <article
          v-for="diary in entries"
          :key="diary.id"
          class="diary-row diary-entry-clickable"
          @click="openDiary(diary)"
        >
          <strong
            class="diary-row-emotion"
            :class="`emotion-${diary.emotion.toLowerCase()}`"
          >{{ displayEmotion(diary.emotion) }}</strong>
          <span class="diary-row-content">{{ diary.content }}</span>
          <time class="diary-row-time">{{ formatDateTime(diary.createdAt) }}</time>
          <div class="diary-row-actions">
            <button
              class="text-button"
              type="button"
              :disabled="analysisLoading"
              @click.stop="emit('analyze', diary)"
            >
              {{ analysisLoading ? '分析中...' : (diary.analyzedAt ? '查看分析' : 'AI 分析') }}
            </button>
            <button class="text-button danger-button" type="button" @click.stop="emit('delete', diary)">删除</button>
          </div>
        </article>
      </div>

      <div v-if="!entriesLoading && !entries.length" class="empty-state diary-empty">{{ emptyHint }}</div>

      <div v-if="totalPages > 1" class="diary-pagination">
        <button class="secondary small" type="button" :disabled="page === 0" @click="emit('page', page - 1)">
          上一页
        </button>
        <span>第 {{ page + 1 }} / {{ totalPages }} 页</span>
        <button
          class="secondary small"
          type="button"
          :disabled="page + 1 >= totalPages"
          @click="emit('page', page + 1)"
        >
          下一页
        </button>
      </div>
    </section>

    <section class="diary-section diary-trend">
      <div class="diary-section-head">
        <div>
          <h3>情绪趋势</h3>
        </div>
      </div>
      <div v-if="trend.length" class="mood-chart">
        <div
          v-for="(item, index) in trend"
          :key="item.date"
          class="mood-column"
          :title="item.count ? `${item.date} ~ ${item.dateEnd} 共 ${item.count} 篇 · 最好 ${displayEmotion(item.emotion)}` : `${formatDateTime(item.date)} · ${displayEmotion(item.emotion)}`"
        >
          <div class="mood-track">
            <div
              class="mood-bar"
              :class="item.emotion.toLowerCase()"
              :style="{ height: moodHeight(item.emotion) }"
            />
          </div>
          <!-- 标签始终渲染（内容可能为空串）：v-if 会让该列少一行高度，柱子底部就错位了 -->
          <span class="mood-date">{{ showDateLabel(index) ? shortDate(item.date) : '' }}</span>
        </div>
      </div>
      <p v-if="!trend.length" class="empty-state">这段时间还没有记录，趋势图会在写下日记后出现。</p>
    </section>

    <div v-if="selectedDiary" class="diary-modal-backdrop" @click.self="selectedDiary = null">
      <section class="diary-modal diary-detail-modal" role="dialog" aria-modal="true">
        <div class="diary-modal-head">
          <h3>{{ editing ? '编辑日记' : '日记详情' }}</h3>
          <button class="icon" type="button" @click="selectedDiary = null"><X :size="18" /></button>
        </div>
        <template v-if="editing">
          <label class="diary-field">
            <span>情绪</span>
            <select v-model="editEmotion">
              <option value="HAPPY">☀️ 开心</option>
              <option value="CALM">🌿 平静</option>
              <option value="STRESSED">⚡ 压力大</option>
              <option value="ANXIOUS">🌪️ 焦虑</option>
              <option value="LOW">🌧️ 低落</option>
            </select>
          </label>
          <label class="diary-field">
            <span>内容</span>
            <textarea v-model="editContent" rows="10" maxlength="10000" />
          </label>
          <div class="diary-modal-actions">
            <button class="secondary" type="button" @click="editing = false">取消</button>
            <button class="primary-button" type="button" @click="saveEdit">保存修改</button>
          </div>
        </template>
        <template v-else>
          <div class="diary-entry-meta">
            <strong :class="`emotion-${selectedDiary.emotion.toLowerCase()}`">
              {{ displayEmotion(selectedDiary.emotion) }}
            </strong>
            <time>{{ formatDateTime(selectedDiary.createdAt) }}</time>
          </div>
          <p class="diary-detail-content">{{ selectedDiary.content }}</p>
          <div class="diary-modal-actions">
            <button class="secondary" type="button" @click="startEdit">编辑</button>
            <button class="primary-button" type="button" @click="selectedDiary = null">关闭</button>
          </div>
        </template>
      </section>
    </div>
  </section>
</template>
