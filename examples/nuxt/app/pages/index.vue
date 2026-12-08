<script setup lang="ts">
import { api } from '#convex/api'

// fetched during SSR, then kept live over the WebSocket
const { data: tasks } = await useConvexQuery(api.tasks.list)

const { mutate: addTask, isPending } = useConvexMutation(api.tasks.add)
const text = ref('')

async function submit() {
  await addTask({ text: text.value })
  text.value = ''
}
</script>

<template>
  <main>
    <h1>Tasks</h1>
    <form @submit.prevent="submit">
      <input v-model="text" placeholder="New task">
      <button type="submit" :disabled="isPending">
        Add
      </button>
    </form>
    <ul>
      <li v-for="task in tasks" :key="task._id">
        {{ task.text }}
      </li>
    </ul>
  </main>
</template>
