import { v } from 'convex/values'
import { mutation, query } from './_generated/server'

export const list = query({
  args: {},
  handler: ctx => ctx.db.query('tasks').order('desc').collect(),
})

export const add = mutation({
  args: { text: v.string() },
  handler: (ctx, { text }) => ctx.db.insert('tasks', { text }),
})
