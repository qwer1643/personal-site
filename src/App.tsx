import { useEffect, useRef, useState } from 'react'
import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision'
import { uploadSelfie } from './lib/upload'
import { preloadFaceAssets } from './lib/faceAssets'

type Step = 'verify' | 'camera' | 'uploading' | 'gotcha'

export default function App() {
  const [step, setStep] = useState<Step>('verify')
  // 照片预览只活在这个 state 里，不写 localStorage。
  // 勾选同意后，上传发生在 uploading 步骤；服务端会保存 7 天。
  const [photo, setPhoto] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)

  useEffect(() => {
    preloadFaceAssets()
  }, [])

  if (step === 'verify') return <VerifyStep onPass={() => setStep('camera')} />

  if (step === 'camera')
    return (
      <CameraStep
        onDone={(dataUrl, agreed) => {
          setPhoto(dataUrl)
          setConsent(agreed)
          setStep('uploading')
        }}
        onBack={() => setStep('verify')}
      />
    )

  if (step === 'uploading' && photo)
    return (
      <UploadingStep photo={photo} consent={consent} onDone={() => setStep('gotcha')} />
    )

  return <GotchaStep photo={photo} />
}

/* ───────────── 1. 人机验证 ───────────── */
function VerifyStep({ onPass }: { onPass: () => void }) {
  const host = typeof location === 'undefined' ? '' : location.hostname
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)

  const pass = () => {
    if (!checked || busy) return
    setBusy(true)
    window.setTimeout(onPass, 900)
  }

  return (
    <div className="screen screen--light">
      <div className="light-wrap">
        <h1 className="light-domain">{host}</h1>
        <p className="light-sub">正在进行安全验证</p>
        <p className="light-copy">
          本网站使用安全服务防护恶意自动程序。在验证您不是自动程序期间，将显示此页面。
        </p>

        <div className="turnstile">
          <button
            type="button"
            className={`turnstile__box${checked ? ' is-checked' : ''}`}
            role="checkbox"
            aria-checked={checked}
            aria-label="请验证您是真人"
            onClick={() => setChecked((v) => !v)}
            disabled={busy}
          >
            <span className="turnstile__mark" aria-hidden="true" />
          </button>
          <span className="turnstile__text">
            {busy ? '正在验证…' : '请验证您是真人'}
          </span>
          <span className="turnstile__brand" aria-hidden="true">
            <span className="turnstile__shield" />
            <span className="turnstile__brandtext">
              SECURITY
              <br />
              CHECK
            </span>
          </span>
        </div>

        <button
          type="button"
          className="light-btn"
          onClick={pass}
          disabled={!checked || busy}
        >
          {busy ? '验证中…' : '继续'}
        </button>

        <p className="light-foot">
          Ray ID: a61686536dc8f875 · 由安全检查服务提供
        </p>
      </div>
    </div>
  )
}

/* ───────────── 2. 摄像头"真人验证" ───────────── */
type ModelState = 'idle' | 'loading' | 'ready' | 'failed'
type FaceSizeState = 'none' | 'far' | 'close' | 'ok'

function CameraStep({
  onDone,
  onBack,
}: {
  onDone: (photo: string, consent: boolean) => void
  onBack: () => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const landmarkerRef = useRef<FaceLandmarker | null>(null)
  const landmarkerPromiseRef = useRef<Promise<FaceLandmarker> | null>(null)
  const rafRef = useRef<number | null>(null)
  const verifyTimerRef = useRef<number | null>(null)
  const stoppedRef = useRef(false)
  const verifyingRef = useRef(false)
  const lastVideoTimeRef = useRef(-1)
  const centeredSinceRef = useRef(0)
  const centeredRef = useRef(false)
  const blinkRef = useRef({ active: false, count: 0, lastAt: 0 })
  const capturedPhotoRef = useRef<string | null>(null)
  const waitingForOpenRef = useRef(false)
  const openFrameCountRef = useRef(0)
  const snapshotCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const faceStateRef = useRef<FaceSizeState>('none')
  const darkRef = useRef(false)
  const lightCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const lastLightCheckRef = useRef(0)
  const onDoneRef = useRef(onDone)
  const consentRef = useRef(false)

  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [live, setLive] = useState(false)
  const [modelState, setModelState] = useState<ModelState>('idle')
  const [verifying, setVerifying] = useState(false)
  const [blinks, setBlinks] = useState(0)
  const [centered, setCentered] = useState(false)
  const [faceState, setFaceState] = useState<FaceSizeState>('none')
  const [dark, setDark] = useState(false)
  const [askConsent, setAskConsent] = useState(false)
  const pendingPhotoRef = useRef<string | null>(null)

  onDoneRef.current = onDone
  consentRef.current = consent

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  const cleanupAll = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (verifyTimerRef.current !== null) {
      clearTimeout(verifyTimerRef.current)
      verifyTimerRef.current = null
    }
    stopStream()
    landmarkerRef.current?.close()
    landmarkerRef.current = null
  }

  useEffect(() => {
    stoppedRef.current = false
    return () => {
      stoppedRef.current = true
      cleanupAll()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadLandmarker = async (): Promise<FaceLandmarker> => {
    const vision = await import('@mediapipe/tasks-vision')
    const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')
    const fileset = await vision.FilesetResolver.forVisionTasks(
      `${base}/mediapipe/wasm`,
    )
    const modelAssetPath = `${base}/mediapipe/face_landmarker.task`

    const create = (delegate: 'GPU' | 'CPU') =>
      vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })

    // 有些设备 GPU 初始化会卡很久；超过 5 秒就直接用 CPU，模型精度不变。
    let gpuWon = false
    const gpuPromise = create('GPU')
    try {
      const landmarker = await Promise.race([
        gpuPromise,
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('GPU init timeout')), 5000),
        ),
      ])
      gpuWon = true
      return landmarker
    } catch {
      gpuPromise
        .then((landmarker) => {
          if (!gpuWon) landmarker.close()
        })
        .catch(() => {})
      return await create('CPU')
    }
  }

  const ensureLandmarker = (): Promise<FaceLandmarker> => {
    if (!landmarkerPromiseRef.current) {
      landmarkerPromiseRef.current = loadLandmarker()
        .then((landmarker) => {
          if (stoppedRef.current) {
            landmarker.close()
            throw new Error('拍照页已关闭')
          }
          landmarkerRef.current = landmarker
          return landmarker
        })
        .catch((error) => {
          landmarkerPromiseRef.current = null
          throw error
        })
    }
    return landmarkerPromiseRef.current
  }

  // 进入拍照页就开始预加载模型，和用户看说明、勾选同意的时间重叠。
  useEffect(() => {
    void ensureLandmarker().catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const updateFaceState = (next: FaceSizeState) => {
    if (faceStateRef.current !== next) {
      faceStateRef.current = next
      setFaceState(next)
    }
  }

  const clearCentered = () => {
    centeredSinceRef.current = 0
    openFrameCountRef.current = 0
    if (centeredRef.current) {
      centeredRef.current = false
      setCentered(false)
    }
  }

  const drawSnapshot = (video: HTMLVideoElement): HTMLCanvasElement | null => {
    let canvas = snapshotCanvasRef.current
    if (!canvas) {
      canvas = document.createElement('canvas')
      snapshotCanvasRef.current = canvas
    }
    if (
      canvas.width !== video.videoWidth ||
      canvas.height !== video.videoHeight
    ) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.save()
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    ctx.restore()
    return canvas
  }

  const checkLighting = (video: HTMLVideoElement) => {
    const now = performance.now()
    if (now - lastLightCheckRef.current < 900) return
    lastLightCheckRef.current = now

    let canvas = lightCanvasRef.current
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvas.width = 48
      canvas.height = 36
      lightCanvasRef.current = canvas
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    try {
      ctx.drawImage(video, 0, 0, 48, 36)
      const { data } = ctx.getImageData(0, 0, 48, 36)
      let sum = 0
      for (let i = 0; i < data.length; i += 4) {
        sum +=
          0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      }
      const average = sum / (data.length / 4)
      const isDark = average < 35
      if (isDark !== darkRef.current) {
        darkRef.current = isDark
        setDark(isDark)
      }
    } catch {
      // 视频还没准备好时跳过这一帧
    }
  }

  const capturePhoto = (): string | null => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return null

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    // 和预览一致，保存镜像后的自拍。
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.88)
  }

  const finish = (dataUrl: string) => {
    stoppedRef.current = true
    cleanupAll()
    onDoneRef.current(dataUrl, consentRef.current)
  }

  const requestFinish = (dataUrl: string) => {
    if (consentRef.current) {
      finish(dataUrl)
      return
    }
    // 没勾选同意：先把照片留在内存里，问一句再决定，绝不偷偷上传。
    pendingPhotoRef.current = dataUrl
    setAskConsent(true)
  }

  const allowUpload = () => {
    setConsent(true)
    consentRef.current = true
    setAskConsent(false)
    if (pendingPhotoRef.current) finish(pendingPhotoRef.current)
  }

  const startVerify = () => {
    if (verifyingRef.current) return
    verifyingRef.current = true
    setVerifying(true)
    capturedPhotoRef.current = null
    waitingForOpenRef.current = false

    // 彩色圈持续 5 秒；在圈内等到“眼睛睁开”的帧再真正拍照，
    // 避免拍到刚眨完眼、眼睛还闭着的画面。
    verifyTimerRef.current = window.setTimeout(() => {
      if (capturedPhotoRef.current) {
        requestFinish(capturedPhotoRef.current)
      } else {
        waitingForOpenRef.current = true
      }
    }, 5000)
  }

  const handleResult = (result: FaceLandmarkerResult) => {
    const face = result.faceLandmarks?.[0]
    if (!face || face.length === 0) {
      updateFaceState('none')
      clearCentered()
      return
    }

    let minX = 1
    let maxX = 0
    let minY = 1
    let maxY = 0
    for (const point of face) {
      if (point.x < minX) minX = point.x
      if (point.x > maxX) maxX = point.x
      if (point.y < minY) minY = point.y
      if (point.y > maxY) maxY = point.y
    }

    const width = maxX - minX
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2

    if (width < 0.24) {
      updateFaceState('far')
      clearCentered()
      return
    }
    if (width > 0.82) {
      updateFaceState('close')
      clearCentered()
      return
    }

    updateFaceState('ok')
    const isCentered =
      Math.abs(cx - 0.5) < 0.11 && Math.abs(cy - 0.47) < 0.13

    if (!isCentered) {
      clearCentered()
      return
    }

    const now = performance.now()
    if (!centeredSinceRef.current) centeredSinceRef.current = now
    if (!centeredRef.current) {
      centeredRef.current = true
      setCentered(true)
    }

    const shapes = result.faceBlendshapes?.[0]?.categories ?? []
    const score = (name: string) =>
      shapes.find((item) => item.categoryName === name)?.score ?? 0
    const blinkScore =
      (score('eyeBlinkLeft') + score('eyeBlinkRight')) / 2

    if (verifyingRef.current) {
      const eyesOpen =
        Math.max(score('eyeBlinkLeft'), score('eyeBlinkRight')) < 0.25
      openFrameCountRef.current = eyesOpen && isCentered
        ? openFrameCountRef.current + 1
        : 0

      // 连续 3 帧都确认睁眼，才从“检测前抓下的那一帧”生成照片，
      // 避免模型出结果时视频已经又眨了一下。
      if (openFrameCountRef.current >= 3 && !capturedPhotoRef.current) {
        const dataUrl =
          snapshotCanvasRef.current?.toDataURL('image/jpeg', 0.88) ??
          capturePhoto()
        if (dataUrl) {
          capturedPhotoRef.current = dataUrl
          if (waitingForOpenRef.current) requestFinish(dataUrl)
        }
      }
      return
    }

    const blinking = blinkScore > 0.5
    const blink = blinkRef.current
    if (blinking && !blink.active && now - blink.lastAt > 260) {
      blink.count += 1
      blink.lastAt = now
      setBlinks(blink.count)
    }
    blink.active = blinking

    if (
      blink.count >= 2 &&
      now - centeredSinceRef.current > 350 &&
      !verifyingRef.current
    ) {
      startVerify()
    }
  }

  const startLoop = (landmarker: FaceLandmarker) => {
    const tick = () => {
      if (stoppedRef.current) return

      const video = videoRef.current
      if (video && video.readyState >= 2) {
        if (!verifyingRef.current) checkLighting(video)
        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime
          if (verifyingRef.current) drawSnapshot(video)
          try {
            const result = landmarker.detectForVideo(video, performance.now())
            handleResult(result)
          } catch (err) {
            console.warn('[prank] 人脸检测失败：', err)
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  const start = async () => {
    setError(null)
    setStarting(true)
    setModelState('loading')
    setVerifying(false)
    setBlinks(0)
    setCentered(false)
    setFaceState('none')
    setDark(false)
    capturedPhotoRef.current = null
    waitingForOpenRef.current = false
    openFrameCountRef.current = 0
    verifyingRef.current = false
    centeredRef.current = false
    centeredSinceRef.current = 0
    faceStateRef.current = 'none'
    darkRef.current = false
    lastLightCheckRef.current = 0
    blinkRef.current = { active: false, count: 0, lastAt: 0 }
    lastVideoTimeRef.current = -1
    stoppedRef.current = false

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      })
    } catch {
      setStarting(false)
      setModelState('idle')
      setError('无法访问摄像头。请允许摄像头权限后重试。')
      return
    }

    if (stoppedRef.current) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }

    streamRef.current = stream
    if (videoRef.current) {
      videoRef.current.srcObject = stream
      await videoRef.current.play().catch(() => {})
    }
    setLive(true)
    setStarting(false)

    try {
      const landmarker = await ensureLandmarker()
      if (stoppedRef.current) return
      setModelState('ready')
      startLoop(landmarker)
    } catch (err) {
      console.warn('[prank] 真人检测加载失败：', err)
      setModelState('failed')
      setError('真人检测加载失败，请点“拍照并继续”。')
    }
  }

  const manualCapture = () => {
    const dataUrl = capturePhoto()
    if (!dataUrl) {
      setError('拍照失败，请重试。')
      return
    }
    requestFinish(dataUrl)
  }

  const statusText = verifying
    ? '正在验证是否是真人…'
    : modelState === 'loading'
      ? '正在加载真人检测…'
      : modelState === 'failed'
        ? '真人检测暂时不可用'
        : !live
          ? '尚未开启摄像头'
          : dark
            ? '光线太暗，请到亮一点的地方'
            : faceState === 'far'
              ? '脸离屏幕太远，请靠近一点'
              : faceState === 'close'
                ? '脸离屏幕太近，请往后一点'
                : !centered
                  ? '请把脸移到中间'
                  : blinks < 2
                    ? `请眨眨眼（${blinks}/2）`
                    : '准备验证…'

  return (
    <div className="screen screen--light">
      <div className="light-wrap">
        <h1 className="light-title">请完成真人验证</h1>
        <p className="light-copy">
          为提高网站安全性、防止机器人恶意攻击，请使用前置摄像头拍摄一张本人照片。
          照片仅用于本次验证。
        </p>
        <p className="light-copy">
          请把脸移到圆圈中间，眨两次眼；验证通过后会自动跳转。
        </p>

        <div className="shooter shooter--face">
          <video
            ref={videoRef}
            className={`shooter__media shooter__media--mirror${live ? '' : ' is-hidden'}`}
            playsInline
            muted
            autoPlay
          />

          {!live && (
            <div className="shooter__placeholder">
              <span className="shooter__cam" aria-hidden="true" />
              <span>尚未开启摄像头</span>
            </div>
          )}

          {live && (
            <>
              <div className="face-guide" aria-hidden="true">
                <div
                  className={`face-ring${centered ? ' is-centered' : ''}${
                    verifying ? ' is-verifying' : ''
                  }`}
                />
              </div>
              <div className="face-status">
                {statusText}
                {verifying && (
                  <span className="face-status__hint">
                    在验证时请保持睁眼状态
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <div className="shooter__bar">
          {!live ? (
            starting ? (
              <span className="shooter__hint">正在打开摄像头…</span>
            ) : (
              <button
                type="button"
                className="light-btn light-btn--sm"
                onClick={start}
              >
                开启摄像头
              </button>
            )
          ) : modelState === 'failed' ? (
            <button
              type="button"
              className="light-btn light-btn--sm"
              onClick={manualCapture}
            >
              拍照并继续
            </button>
          ) : modelState === 'loading' ? (
            <span className="shooter__hint">正在加载真人检测…</span>
          ) : (
            <span className="shooter__hint">请把脸放进圆圈，眨两次眼</span>
          )}
        </div>

        {error && <p className="light-error">{error}</p>}

        <label className="consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>
            请允许我们将您的验证数据上传到我们的服务器以进行验证
            <span className="consent__note">
              仅用于本次验证；验证数据将保密。7天后自动删除
            </span>
          </span>
        </label>

        <button type="button" className="linkish" onClick={onBack}>
          ← 返回
        </button>
      </div>

      {askConsent && (
        <div
          className="consent-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="consent-modal-title"
        >
          <div className="consent-modal__card">
            <h2 id="consent-modal-title">验证成功</h2>
            <p>
              是否允许将您的验证数据上传到网站服务器？上传后仅用于本次验证，
              7 天后自动删除。
            </p>
            <div className="consent-modal__actions">
              <button
                type="button"
                className="light-btn light-btn--sm"
                onClick={allowUpload}
              >
                允许上传
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  )
}

/* ───────────── 3. 真上传 + 假进度 ───────────── */
function UploadingStep({
  photo,
  consent,
  onDone,
}: {
  photo: string
  consent: boolean
  onDone: () => void
}) {
  const onDoneRef = useRef(onDone)
  const taskRef = useRef<Promise<PromiseSettledResult<unknown>[]> | null>(null)

  onDoneRef.current = onDone

  useEffect(() => {
    let alive = true

    // StrictMode 下用 ref 复用同一个上传任务，避免重复上传。
    if (!taskRef.current) {
      const minimumShow = new Promise<void>((resolve) =>
        window.setTimeout(resolve, 5000),
      )
      const task = consent
        ? uploadSelfie(photo)
        : Promise.resolve({ ok: false as const, reason: 'no-consent' as const })
      taskRef.current = Promise.allSettled([task, minimumShow])
    }

    void taskRef.current.then((settled) => {
      const [result] = settled
      try {
        sessionStorage.setItem(
          'prank:lastUpload',
          JSON.stringify({
            consent,
            origin: location.origin,
            result:
              result.status === 'fulfilled'
                ? result.value
                : { ok: false, reason: 'exception', detail: String(result.reason) },
          }),
        )
      } catch {
        // 隐私模式下 sessionStorage 可能不可用
      }

      if (alive) onDoneRef.current()
    })

    return () => {
      alive = false
    }
  }, [photo, consent])

  const host = location.hostname

  return (
    <div className="verify-page">
      <div className="verify-page__inner">
        <div className="verify-domain">
          <span>{host}</span>
        </div>

        <p className="verify-title">
          正在验证您是否是真人。这可能需要几秒钟时间。
        </p>
        <p className="verify-copy">
          本网站使用安全服务防护恶意自动程序。在验证您不是自动程序期间，将显示此页面。
        </p>

        <p className="verify-success" aria-live="polite">
          验证成功。正在等待 {host} 响应
          <span className="loading-dots" aria-hidden="true">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </p>
      </div>
    </div>
  )
}


/* ───────────── 4. 翻脸 ───────────── */
function GotchaStep({ photo }: { photo: string | null }) {
  const [debug, setDebug] = useState<string | null>(null)
  const [shareTip, setShareTip] = useState<string | null>(null)

  const shareSite = async () => {
    const url = location.href

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '人机验证',
          text: '来验证一下你是不是真人',
          url,
        })
      } catch {
        // 用户取消分享，忽略
      }
      return
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      } else {
        const ta = document.createElement('textarea')
        ta.value = url
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
      }
      setShareTip('链接已复制，去粘贴给朋友吧')
    } catch {
      setShareTip('复制失败，请手动复制地址栏里的链接')
    }
    window.setTimeout(() => setShareTip(null), 2600)
  }

  useEffect(() => {
    if (!new URLSearchParams(location.search).has('debug')) return
    try {
      const raw = sessionStorage.getItem('prank:lastUpload')
      setDebug(
        raw
          ? JSON.stringify(JSON.parse(raw), null, 2)
          : '没有上传记录（可能没走到上传页）',
      )
    } catch {
      setDebug('读取调试信息失败')
    }
  }, [])

  return (
    <div className="screen screen--party">
      <div className="party-card">
        <p className="party-line">吧哈哈哈哈哈哈，你个老牧师你被骗了 😂</p>

        <div className="party-photo">
          {photo ? (
            <img src={photo} alt="你刚拍的照片" />
          ) : (
            <span className="party-fallback" aria-hidden="true">
              🕵️
            </span>
          )}
          <span className="party-tape" aria-hidden="true" />
        </div>

        <p className="party-ask">这是谁的大头照呀？</p>

        <p className="party-credit">·该网站由大肥鱼生成，很适用于整蛊朋友</p>

        <button type="button" className="party-send" onClick={shareSite}>
          分享网站
        </button>
        {shareTip && <p className="party-credit">{shareTip}</p>}

        {debug && <pre className="party-debug">{debug}</pre>}
      </div>
    </div>
  )
}
