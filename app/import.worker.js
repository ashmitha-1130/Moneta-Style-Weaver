import { unpack } from './results.mjs'

self.onmessage = async ({ data: file }) => {
  try {
    const result = await unpack(file, (progress) => self.postMessage({ progress }))
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
