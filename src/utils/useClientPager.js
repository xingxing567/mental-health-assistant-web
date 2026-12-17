import { computed, ref, watch } from 'vue';

/**
 * 前端列表分页（接口返回全量数组时使用，不改后端）。
 *
 * @param {import('vue').Ref<Array>|import('vue').ComputedRef<Array>} source 数据源
 * @param {number} pageSize 每页条数
 */
export function useClientPager(source, pageSize) {
  const page = ref(0);
  const total = computed(() => (source.value || []).length);
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));
  const currentPage = computed(() => Math.min(page.value, totalPages.value - 1));
  const items = computed(() => {
    const list = source.value || [];
    const start = currentPage.value * pageSize;
    return list.slice(start, start + pageSize);
  });

  // 数据源被整体替换（搜索/筛选/重新加载）时回到第一页
  watch(source, () => {
    page.value = 0;
  });
  // 新增导致总数变多时回到第一页让新条目可见；删除后页码越界自动夹紧
  watch(total, (next, prev) => {
    if (next > prev) {
      page.value = 0;
      return;
    }
    if (page.value > totalPages.value - 1) {
      page.value = totalPages.value - 1;
    }
  });

  function go(next) {
    if (next < 0 || next >= totalPages.value) {
      return;
    }
    page.value = next;
  }

  function reset() {
    page.value = 0;
  }

  return { page: currentPage, total, totalPages, items, go, reset, pageSize };
}
