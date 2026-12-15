<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createBreathOrb } from '../utils/breathOrbRenderer';

const props = defineProps({
  running: { type: Boolean, default: false },
  phaseKey: { type: String, default: 'INHALE' },
  phaseLabel: { type: String, default: '准备' },
  phaseSeconds: { type: Number, default: 4 },
  secondsLeft: { type: Number, default: 4 },
});

const canvasEl = ref(null);
let orb = null;

function sync() {
  orb?.setState({
    running: props.running,
    phaseKey: props.phaseKey,
    phaseSeconds: props.phaseSeconds,
    secondsLeft: props.secondsLeft,
  });
}

onMounted(() => {
  orb = createBreathOrb(canvasEl.value);
  sync();
});

watch(() => [props.running, props.phaseKey, props.phaseSeconds, props.secondsLeft], sync);

onBeforeUnmount(() => {
  orb?.destroy();
  orb = null;
});
</script>

<template>
  <div class="breath-orb">
    <canvas ref="canvasEl" aria-hidden="true"></canvas>
    <div class="breath-orb-label">
      <strong>{{ running ? phaseLabel : '准备' }}</strong>
      <span>{{ running ? secondsLeft : phaseSeconds }} 秒</span>
    </div>
  </div>
</template>

<style scoped>
.breath-orb {
  position: relative;
  width: 300px;
  max-width: 78vw;
  aspect-ratio: 1;
}

.breath-orb canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.breath-orb-label {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 6px;
  color: #285858;
  text-align: center;
  pointer-events: none;
}

.breath-orb-label strong {
  font-family: Fraunces, serif;
  font-size: 24px;
  font-weight: 600;
}

.breath-orb-label span {
  font-size: 14px;
  color: #59766c;
}

html.mh-theme-dark .breath-orb-label {
  color: #d8ece5;
}

html.mh-theme-dark .breath-orb-label span {
  color: #a7c4b9;
}
</style>