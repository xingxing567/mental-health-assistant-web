<script setup>
import { AlertTriangle, Info, LoaderCircle } from 'lucide-vue-next';

defineProps({
  visible: { type: Boolean, default: false },
  title: { type: String, default: '操作确认' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '确认' },
  cancelText: { type: String, default: '取消' },
  danger: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
});

const emit = defineEmits(['confirm', 'cancel']);
</script>

<template>
  <div v-if="visible" class="modal-backdrop" @click.self="emit('cancel')">
    <section
      class="confirm-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-message"
    >
      <div class="confirm-icon" :class="{ danger }">
        <AlertTriangle v-if="danger" :size="20" />
        <Info v-else :size="20" />
      </div>
      <h2 id="confirm-modal-title" class="confirm-title">{{ title }}</h2>
      <p id="confirm-modal-message" class="confirm-message">{{ message }}</p>
      <div class="confirm-actions">
        <button
          class="confirm-btn ghost"
          type="button"
          :disabled="busy"
          @click="emit('cancel')"
        >
          {{ cancelText }}
        </button>
        <button
          class="confirm-btn solid"
          :class="{ danger }"
          type="button"
          :disabled="busy"
          @click="emit('confirm')"
        >
          <LoaderCircle v-if="busy" class="confirm-spin" :size="14" />
          {{ confirmText }}
        </button>
      </div>
    </section>
  </div>
</template>
