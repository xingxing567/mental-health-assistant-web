<script setup>
import { ref } from 'vue';
import {
  ArrowRight,
  ClipboardCheck,
  Lock,
  MessageCircle,
  NotebookPen,
  Quote,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
  Wind,
} from 'lucide-vue-next';
import { userApi } from '../api/modules';

const emit = defineEmits(['success']);

const mode = ref('login');
const form = ref({
  username: '',
  password: '',
  confirmPassword: '',
  nickname: '',
  gender: '',
  age: null,
});
const loading = ref(false);
const error = ref('');

async function submit() {
  error.value = '';
  loading.value = true;

  try {
    const response = mode.value === 'login'
      ? await userApi.login({
        username: form.value.username,
        password: form.value.password,
      })
      : await userApi.register(form.value);

    emit('success', response);
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    loading.value = false;
  }
}

function toggleMode() {
  mode.value = mode.value === 'login' ? 'register' : 'login';
  error.value = '';
}
</script>

<template>
  <main class="auth-page lb-page">
    <div class="lb-root" :class="{ 'is-register': mode === 'register' }">
      <section class="lb-left">
        <span class="lb-ring-1" aria-hidden="true"></span>
        <span class="lb-ring-2" aria-hidden="true"></span>
        <span class="lb-dots" aria-hidden="true"></span>
        <svg class="lb-contour" viewBox="0 0 600 600" fill="none" aria-hidden="true">
          <path d="M-20 420 C 90 350, 190 452, 310 390 S 500 282, 630 342" stroke="#2F6B58" stroke-width="1.1" />
          <path d="M-20 468 C 100 398, 214 500, 336 438 S 528 330, 650 392" stroke="#2F6B58" stroke-width="1.1" />
          <path d="M-20 516 C 116 446, 240 548, 362 486 S 548 378, 672 440" stroke="#2F6B58" stroke-width="1.1" />
          <path d="M-20 564 C 132 494, 264 596, 386 534 S 566 426, 694 490" stroke="#B08644" stroke-width="1" opacity=".6" />
        </svg>

        <header class="lb-top">
          <div class="lb-brand">
            <div class="lb-logo"><Sparkles :size="18" :stroke-width="1.9" /></div>
            <div class="lb-brand-name">
              <b>心岛</b>
              <small>MINDHARBOR</small>
            </div>
          </div>
          <span class="lb-top-tag"><i></i>心理陪伴与科普空间</span>
        </header>

        <div class="lb-main">
          <div class="lb-copy">
            <span class="lb-eyebrow">MINDHARBOR · A QUIET PLACE</span>
            <h1>心里的事，<br />可以<em>慢慢说</em>。</h1>
            <p class="lb-lead">
              想聊聊的时候，有 AI 温柔回应；想安静的时候，可以写写日记、做个小测评、练几次呼吸。
              心岛把照顾情绪的小事，放在一个随时能回来的地方。
            </p>
            <div class="lb-feats">
              <span class="lb-feat"><MessageCircle :size="14" :stroke-width="1.8" />AI 陪伴对话</span>
              <span class="lb-feat"><NotebookPen :size="14" :stroke-width="1.8" />情绪日记</span>
              <span class="lb-feat"><ClipboardCheck :size="14" :stroke-width="1.8" />心理测评</span>
              <span class="lb-feat"><Wind :size="14" :stroke-width="1.8" />放松练习</span>
            </div>
          </div>
        </div>

        <div class="lb-note">
          <ShieldCheck :size="15" :stroke-width="1.8" />
          <span>
            心岛仅提供心理陪伴、科普与自我调节建议，不能替代专业医疗诊断。
            如遇危机，请立即联系信任的人、当地心理援助热线或紧急医疗服务。
          </span>
        </div>
        <div class="lb-foot-line">
          <span>MINDHARBOR</span>
          <span>照顾情绪，从一件小事开始</span>
        </div>

        <div class="lb-float-diary" aria-hidden="true">
          <div class="lb-diary-head">
            <span>情绪日记</span>
            <span class="lb-diary-chip"><i></i>今天 · 平静</span>
          </div>
          <p class="lb-diary-text">把拖了很久的事做完了一件，心里松了一点。</p>
          <div class="lb-diary-moods">
            <span>最近 7 天</span>
            <i></i><i></i><i></i><i></i><i></i><i></i><i></i>
          </div>
        </div>

        <div class="lb-float-breath" aria-hidden="true">
          <div class="lb-breath-ring">
            <svg viewBox="0 0 58 58" fill="none">
              <circle cx="29" cy="29" r="25" stroke="rgba(176,134,68,.22)" stroke-width="2" />
              <circle
                cx="29"
                cy="29"
                r="25"
                stroke="#B08644"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-dasharray="102 157"
                transform="rotate(-90 29 29)"
              />
            </svg>
            <b>4-7-8</b>
          </div>
          <div class="lb-breath-meta">
            <span>放松小工具</span>
            <b>跟着呼吸慢下来</b>
            <small>吸气 4s · 屏息 7s · 呼气 8s</small>
          </div>
        </div>
      </section>

      <section class="lb-right">
        <div class="lb-auth-wrap">
          <div class="lb-auth">
            <span class="lb-auth-eyebrow">{{ mode === 'login' ? 'WELCOME BACK' : 'JOIN MIND HARBOR' }}</span>
            <h1>{{ mode === 'login' ? '欢迎回来' : '创建账号' }}</h1>
            <p class="lb-auth-sub">
              {{ mode === 'login' ? '登录后继续你的记录、测评与练习。' : '留一个称呼，让心岛记住你。' }}
            </p>

            <form class="lb-form" @submit.prevent="submit">
              <div class="lb-field">
                <label for="auth-username">账号</label>
                <div class="lb-input-wrap">
                  <span class="ico"><User :size="16" :stroke-width="1.8" /></span>
                  <input
                    id="auth-username"
                    v-model.trim="form.username"
                    class="lb-input"
                    required
                    autocomplete="username"
                  />
                </div>
              </div>

              <div class="lb-field">
                <label for="auth-password">密码</label>
                <div class="lb-input-wrap">
                  <span class="ico"><Lock :size="16" :stroke-width="1.8" /></span>
                  <input
                    id="auth-password"
                    v-model="form.password"
                    class="lb-input"
                    required
                    minlength="6"
                    type="password"
                    autocomplete="current-password"
                  />
                </div>
              </div>

              <template v-if="mode === 'register'">
                <div class="lb-field">
                  <label for="auth-confirm-password">确认密码</label>
                  <div class="lb-input-wrap">
                    <span class="ico"><Lock :size="16" :stroke-width="1.8" /></span>
                    <input
                      id="auth-confirm-password"
                      v-model="form.confirmPassword"
                      class="lb-input"
                      required
                      minlength="6"
                      type="password"
                      autocomplete="new-password"
                    />
                  </div>
                </div>

                <div class="lb-field">
                  <label for="auth-nickname">用户名</label>
                  <div class="lb-input-wrap">
                    <span class="ico"><User :size="16" :stroke-width="1.8" /></span>
                    <input
                      id="auth-nickname"
                      v-model.trim="form.nickname"
                      class="lb-input"
                      required
                      autocomplete="nickname"
                    />
                  </div>
                </div>
              </template>

              <p v-if="error" class="lb-error" role="alert">{{ error }}</p>
              <button class="lb-submit" type="submit" :disabled="loading">
                {{ loading ? '处理中...' : mode === 'login' ? '登录' : '注册并登录' }}
                <ArrowRight v-if="!loading" :size="16" :stroke-width="2" />
              </button>
            </form>

            <button class="lb-switch" type="button" @click="toggleMode">
              <UserPlus :size="14" :stroke-width="1.9" />
              {{ mode === 'login' ? '还没有账号？立即注册' : '已有账号？返回登录' }}
            </button>
            <div class="lb-auth-foot">
              心岛仅提供心理陪伴、科普与自我调节建议，<br />不能替代专业医疗诊断。
            </div>
          </div>

          <div class="lb-quote">
            <Quote :size="15" :stroke-width="1.8" />
            <span>
              {{ mode === 'login' ? '慢慢来，情绪不需要被立刻修好。' : '不必想好要说什么，愿意开口就已经很好。' }}
            </span>
          </div>
        </div>
        <div class="lb-right-foot">心岛 MINDHARBOR · 好好照顾自己</div>
      </section>
    </div>
  </main>
</template>
