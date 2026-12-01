/**
 * vision.js — Memuat MediaPipe Tasks Vision (Hand Landmarker + Image Segmenter)
 * langsung dari CDN, dengan GPU dan fallback ke CPU.
 *
 * Ingin offline / self-host? Unduh file model ke folder /models lalu
 * ganti URL di CONFIG di bawah (lihat README).
 */
export const CONFIG = {
  tasksVersion: '0.10.14',
  handModel:
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  segModel:
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
};

const base = () => `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${CONFIG.tasksVersion}`;

async function importTasks() {
  const tries = [`${base()}/vision_bundle.mjs`, `${base()}/+esm`];
  let lastErr;
  for (const url of tries) {
    try {
      const mod = await import(/* @vite-ignore */ url);
      const m = mod.FilesetResolver ? mod : mod.default;
      if (m && m.FilesetResolver) return m;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Gagal memuat MediaPipe');
}

async function withFallback(create, label, onStatus) {
  try {
    return await create('GPU');
  } catch (e) {
    console.warn(`[vision] ${label} GPU gagal, pakai CPU`, e);
    onStatus?.(`${label}: mode CPU`);
    return await create('CPU');
  }
}

/**
 * @returns {Promise<{hands: any, segmenter: any}>}
 */
export async function loadVision(onStatus = () => {}) {
  onStatus('Memuat mesin AI…');
  const { FilesetResolver, HandLandmarker, ImageSegmenter } = await importTasks();
  const fileset = await FilesetResolver.forVisionTasks(`${base()}/wasm`);

  onStatus('Memuat model tangan…');
  const hands = await withFallback(
    (delegate) =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: CONFIG.handModel, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
    'Hand',
    onStatus
  );

  onStatus('Memuat model segmentasi…');
  let segmenter = null;
  try {
    segmenter = await withFallback(
      (delegate) =>
        ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: CONFIG.segModel, delegate },
          runningMode: 'VIDEO',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        }),
      'Segmenter',
      onStatus
    );
  } catch (e) {
    // Tetap jalan tanpa segmentasi (efek akan menimpa orang)
    console.error('[vision] segmentasi tidak tersedia', e);
  }
  return { hands, segmenter };
}
