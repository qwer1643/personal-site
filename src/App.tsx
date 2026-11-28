import { useEffect, useRef, useState } from 'react'

type Step = 'verify' | 'camera' | 'uploading' | 'gotcha'

export default function App() {
  const [step, setStep] = useState<Step>('verify')
  // 照片只活在这个 state 里：不请求接口、不写 localStorage、刷新即消失
  const [photo, setPhoto] = useState<string | null>(null)

  if (step === 'verify') return <VerifyStep onPass={() => setStep('camera')} />

  if (step === 'camera')
    return (
      <CameraStep
        onDone={(dataUrl) => {
          setPhoto(dataUrl)
          setStep('uploading')
        }}
        onBack={() => setStep('verify')}
      />
    )

  if (step === 'uploading') return <UploadingStep onDone={() => setStep('gotcha')} />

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
  onDone: (photo: string) => void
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
          <span>请允许我们将您的照片上传到我们的后台以进行验证</span>
        </label>

        <button
          type="button"
          className="light-btn"
          disabled={!photo || !consent}
          onClick={() => photo && onDone(photo)}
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

/* ───────────── 3. 假装上传 ───────────── */
function UploadingStep({ onDone }: { onDone: () => void }) {
  const [pct, setPct] = useState(0)

  useEffect(() => {
    const t = window.setInterval(() => {
      setPct((p) => {
        const next = p + Math.random() * 16
        return next >= 100 ? 100 : next
      })
    }, 240)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    if (pct < 100) return
    const t = window.setTimeout(onDone, 600)
    return () => window.clearTimeout(t)
  }, [pct, onDone])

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


/** 把拍到的照片交给系统分享面板（微信/QQ/相册），不上传任何服务器 */
async function send(dataUrl: string) {
  try {
    const blob = await (await fetch(dataUrl)).blob()
    const file = new File([blob], '大头照.jpg', { type: blob.type || 'image/jpeg' })
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: '我被整了 😂' })
      return
    }
  } catch {
    // 用户取消或浏览器不支持，走下载兜底
  }
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = '大头照.jpg'
  a.click()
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

        {photo && (
          <button type="button" className="party-send" onClick={() => void send(photo)}>
            把这张发给他
          </button>
        )}

        <p className="party-small">照片还在你手机上，发不发你说了算 😏</p>
      </div>
    </div>
  )
}
