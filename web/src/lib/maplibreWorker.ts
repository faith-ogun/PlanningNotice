import { setWorkerUrl } from 'maplibre-gl'
// Vite bundles MapLibre's module worker with its imports and gives us its URL.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

setWorkerUrl(workerUrl)
