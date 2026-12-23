import { useEffect, useRef, useState } from 'react'
import { attachPhotos, release } from '../app/results.mjs'
import { limits } from '../lib/results/archive.mjs'

const startWorker = () => new Worker(new URL('../app/import.worker.js', import.meta.url))
export function useResults(onLoad) {
  const [archive, setArchive] = useState(null),
    [progress, setProgress] = useState(''),
    [error, setError] = useState('')
  const worker = useRef(null),
    version = useRef(0),
    request = useRef(null)
  useEffect(() => {
    worker.current = startWorker()
    return () => {
      version.current++
      worker.current?.terminate()
      request.current?.abort()
    }
  }, [])
  useEffect(() => () => release(archive), [archive])
  async function load(file, runId = null) {
    if (!file && !runId) return
    const id = ++version.current
    if (request.current) {
      request.current.abort()
      worker.current.terminate()
      worker.current = startWorker()
    }
    const controller = new AbortController()
    request.current = controller
    setProgress(file ? 'Reading ZIP…' : 'Downloading local output…')
    setError('')
    try {
      if (!file) {
        const response = await fetch('/api/model/runs/' + runId + '/download', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        })
        if (!response.ok) throw Error('Model output unavailable. Retry loading results.')
        file = new File([await response.blob()], 'Style_Weaver_Results.zip', { type: 'application/zip' })
      }
      if (id !== version.current) return
      if (file.size > limits.compressed)
        throw Error('ZIP exceeds 128 MiB. Export a smaller results archive.')
      const result = await new Promise((resolve, reject) => {
        const current = worker.current
        controller.signal.onabort = () => reject(Error('Import stopped.'))
        current.onmessage = ({ data }) => {
          if (id !== version.current) return
          if (data.progress) setProgress(data.progress)
          else if (data.error) reject(Error(data.error))
          else resolve(data.result)
        }
        current.onerror = () => reject(Error('Import worker failed. Reload the page and retry.'))
        current.postMessage(file)
      })
      if (id !== version.current) return
      setArchive({ ...attachPhotos(result, file), runId, id })
      onLoad()
    } catch (e) {
      if (id === version.current) setError(e.message)
    } finally {
      if (id === version.current) {
        request.current = null
        setProgress('')
      }
    }
  }
  return { archive, progress, error, setError, load, version }
}
