<script setup>
defineProps({
  page: { type: Number, required: true },
  totalPages: { type: Number, required: true },
  total: { type: Number, default: 0 },
  unit: { type: String, default: '条' },
});

const emit = defineEmits(['change']);
</script>

<template>
  <div v-if="totalPages > 1" class="list-pager" role="navigation" aria-label="列表分页">
    <button
      class="list-pager-btn"
      :class="{ off: page <= 0 }"
      type="button"
      :disabled="page <= 0"
      @click="emit('change', page - 1)"
    >
      ← 上一页
    </button>
    <span class="list-pager-info">
      第 {{ page + 1 }} / {{ totalPages }} 页<template v-if="total"> · 共 {{ total }} {{ unit }}</template>
    </span>
    <button
      class="list-pager-btn"
      :class="{ off: page >= totalPages - 1 }"
      type="button"
      :disabled="page >= totalPages - 1"
      @click="emit('change', page + 1)"
    >
      下一页 →
    </button>
  </div>
</template>
