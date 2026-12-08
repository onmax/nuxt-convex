<script setup lang="ts">
import { api } from '#convex/api'

const whoami = await useConvexQuery(api.users.whoami, {})
// Resolves during SSR too, so pages can render sign-in forms on the server
useConvexAuthActions()
</script>

<template>
  <main>
    <p id="whoami">
      {{ whoami.data.value }}
    </p>
    <ConvexAuthenticated>
      <p id="signed-in">
        signed-in
      </p>
    </ConvexAuthenticated>
    <ConvexUnauthenticated>
      <p id="signed-out">
        signed-out
      </p>
    </ConvexUnauthenticated>
  </main>
</template>
