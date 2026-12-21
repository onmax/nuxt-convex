import type { Ref } from 'vue'
import { computed, shallowReadonly, shallowRef } from 'vue'
import { errors } from './internal/diagnostics'
import { normalizeError, useConvexRuntimeContext } from './internal/useConvexRuntimeContext'
import { useConvexStorage } from './useConvexStorage'

export interface UseConvexUploadOptions {
  generateUploadUrl?: () => Promise<string>
  onSuccess?: (storageId: string, file: File) => void | Promise<void>
  onError?: (error: Error) => void
  onProgress?: (progress: { loaded: number, total: number }) => void
}

export interface UseConvexUploadReturn {
  /** Uploads `file` and resolves with its storage id, or `null` on failure or abort. */
  upload: (file: File, options?: { signal?: AbortSignal }) => Promise<string | null>
  isUploading: Readonly<Ref<boolean>>
  /** 0 to 100. */
  progress: Readonly<Ref<number>>
  error: Readonly<Ref<Error | null>>
}

function post(url: string, file: File, signal: AbortSignal | undefined, onProgress: (loaded: number, total: number) => void): Promise<string> {
  if (signal?.aborted)
    return Promise.reject(signal.reason ?? new DOMException('Upload aborted', 'AbortError'))

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const onAbort = (): void => xhr.abort()
    const cleanup = (): void => signal?.removeEventListener('abort', onAbort)
    xhr.open('POST', url)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.upload.onprogress = event => onProgress(event.loaded, event.lengthComputable ? event.total : file.size)
    xhr.onload = () => {
      cleanup()
      if (xhr.status >= 200 && xhr.status < 300)
        resolve(xhr.responseText)
      else
        reject(new Error(`[vue-convex/storage] Upload failed: ${xhr.status} ${xhr.statusText}`))
    }
    xhr.onerror = () => {
      cleanup()
      reject(new Error('[vue-convex/storage] Upload failed: network error'))
    }
    xhr.onabort = () => {
      cleanup()
      reject(signal?.reason ?? new DOMException('Upload aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    xhr.send(file)
  })
}

/** Convex answers an upload with `{ "storageId": "..." }`. */
function parseStorageId(body: string): string {
  const response: unknown = JSON.parse(body)
  const storageId = typeof response === 'object' && response !== null && 'storageId' in response ? response.storageId : undefined
  if (typeof storageId !== 'string' || storageId.length === 0)
    throw errors.VUE_CONVEX_R0007()
  return storageId
}

export function useConvexUpload(options: UseConvexUploadOptions = {}): UseConvexUploadReturn {
  const { isServer } = useConvexRuntimeContext()
  const storage = useConvexStorage()
  const activeUploads = shallowRef(0)
  const isUploading = computed(() => activeUploads.value > 0)
  const progress = shallowRef(0)
  const error = shallowRef<Error | null>(null)
  let latest = 0

  const fail = (err: unknown, uploadId?: number): null => {
    const normalized = normalizeError(err)
    if (uploadId === undefined || uploadId === latest)
      error.value = normalized
    options.onError?.(normalized)
    return null
  }

  return {
    async upload(file, { signal } = {}) {
      if (isServer)
        return fail(errors.VUE_CONVEX_R0008())

      const uploadId = ++latest
      activeUploads.value += 1
      progress.value = 0
      error.value = null

      try {
        const uploadUrl = await (options.generateUploadUrl ?? storage.generateUploadUrl)()
        signal?.throwIfAborted()
        const body = await post(uploadUrl, file, signal, (loaded, total) => {
          if (uploadId === latest)
            progress.value = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0
          options.onProgress?.({ loaded, total })
        })

        const storageId = parseStorageId(body)
        if (uploadId === latest)
          progress.value = 100
        await options.onSuccess?.(storageId, file)
        return storageId
      }
      catch (err) {
        return fail(err, uploadId)
      }
      finally {
        activeUploads.value -= 1
      }
    },
    isUploading,
    progress: shallowReadonly(progress),
    error: shallowReadonly(error),
  }
}
