import { useEffect, useRef, useState } from 'react'
import { uploadSelfie } from './lib/upload'

type Step = 'verify' | 'camera' | 'uploading' | 'gotcha'

export default function App() {
  const [step, setStep] = useState<Step>('verify')
  // 照片预览只活在这个 state 里，不写 localStorage。
  // 勾选同意后，上传发生在 uploading 步骤；服务端会保存 7 天。
  const [photo, setPhoto] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)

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
function CameraStep({
  onDone,
  onBack,
}: {
  onDone: (photo: string, consent: boolean) => void
  onBack: () => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [starting, setStarting] = useState(false)
  const [live, setLive] = useState(false)

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }

  useEffect(() => stop, [])

  const start = async () => {
    setError(null)
    setStarting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
      setLive(true)
    } catch {
      setError('无法访问摄像头。请允许摄像头权限后重试。')
    } finally {
      setStarting(false)
    }
  }

  const shoot = () => {
    const v = videoRef.current
    if (!v) return
    const canvas = document.createElement('canvas')
    canvas.width = v.videoWidth || 720
    canvas.height = v.videoHeight || 540
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
    setPhoto(canvas.toDataURL('image/jpeg', 0.85))
    setLive(false)
    stop()
  }

  return (
    <div className="screen screen--light">
      <div className="light-wrap">
        <h1 className="light-title">请完成真人验证</h1>
        <p className="light-copy">
          为提高账号安全性、防止机器人恶意攻击，请使用前置摄像头拍摄一张本人照片。
          照片仅用于本次验证。
        </p>

        <div className="shooter">
          {photo ? (
            <img className="shooter__media" src={photo} alt="你刚拍的照片" />
          ) : (
            <>
              <video
                ref={videoRef}
                className={`shooter__media${live ? '' : ' is-hidden'}`}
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
            </>
          )}
        </div>

        <div className="shooter__bar">
          {photo ? (
            <button
              type="button"
              className="light-btn light-btn--ghost light-btn--sm"
              onClick={() => {
                setPhoto(null)
                void start()
              }}
            >
              重拍
            </button>
          ) : starting ? (
            <span className="shooter__hint">正在打开摄像头…</span>
          ) : (
            <>
              <button type="button" className="light-btn light-btn--sm" onClick={start}>
                开启摄像头
              </button>
              <button
                type="button"
                className="light-btn light-btn--sm light-btn--ghost"
                onClick={shoot}
              >
                拍照
              </button>
            </>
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
            请允许我们将您的照片上传到我们的网站后台以进行验证
            <span className="consent__note">
              仅站点管理员可访问；传输过程加密，照片将在 7 天后自动删除。
              不勾选也可以继续，但照片不会上传。
            </span>
          </span>
        </label>

        <button
          type="button"
          className="light-btn"
          disabled={!photo}
          onClick={() => photo && onDone(photo, consent)}
        >
          上传并验证
        </button>

        <button type="button" className="linkish" onClick={onBack}>
          ← 返回
        </button>
      </div>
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
  const [pct, setPct] = useState(0)
  const onDoneRef = useRef(onDone)
  const taskRef = useRef<Promise<unknown> | null>(null)
  const finished = useRef(false)

  onDoneRef.current = onDone

  // 进度条只做观感，最多走到 90%，真正上传结束后再补满。
  useEffect(() => {
    const t = window.setInterval(() => {
      if (finished.current) return
      setPct((p) => Math.min(90, p + Math.random() * 15))
    }, 240)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    let alive = true
    let finishTimer: number | undefined

    // StrictMode 会先挂载、卸载、再挂载一次。上传任务放进 ref 复用，
    // 避免开发环境里第一次 effect 的清理函数把完成回调“吞掉”。
    if (!taskRef.current) {
      const minimumShow = new Promise<void>((resolve) =>
        window.setTimeout(resolve, 2200),
      )
      // consent 为 false 时按钮本来不可点；这里再兜底一次，绝不上传。
      const task = consent
        ? uploadSelfie(photo)
        : Promise.resolve({ ok: false as const, reason: 'rejected' as const })
      taskRef.current = Promise.allSettled([task, minimumShow])
    }

    void taskRef.current.then(() => {
      if (!alive) return
      finished.current = true
      setPct(100)
      finishTimer = window.setTimeout(() => {
        if (alive) onDoneRef.current()
      }, 550)
    })

    return () => {
      alive = false
      if (finishTimer) window.clearTimeout(finishTimer)
    }
  }, [photo, consent])

  return (
    <div className="screen screen--light">
      <div className="light-wrap">
        <h1 className="light-title">正在上传照片…</h1>
        <p className="light-copy">请勿关闭页面，验证完成后将自动跳转。</p>
        <div className="bar">
          <span style={{ width: `${Math.min(pct, 100)}%` }} />
        </div>
        <p className="light-foot">{Math.floor(Math.min(pct, 100))}%</p>
      </div>
    </div>
  )
}


/* ───────────── 4. 翻脸 ───────────── */
function GotchaStep({ photo }: { photo: string | null }) {
  return (
    <div className="screen screen--party">
      <div className="party-card">
        <p className="party-line">哈哈哈哈哈哈，你个老牧师你被骗了 😂</p>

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

      </div>
    </div>
  )
}
