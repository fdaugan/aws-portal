<template>
  <v-main>
    <div class="aws-locked">
      <section class="aws-locked__box">
        <v-icon icon="lock-private" size="48" class="aws-icon-large text-text-muted" />
        <h1 class="aws-h2 mt-4">Locked</h1>
        <p class="mt-2 text-text-body-secondary">
          This browser is not unlocked yet. Open the link printed by <code class="text-no-wrap">aws portal</code> in this browser. It looks like
        </p>
        <p class="aws-mono mt-2">http://127.0.0.1:47820/unlock#…</p>
      </section>
    </div>
  </v-main>
</template>
