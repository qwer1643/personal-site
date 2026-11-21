import { useEffect, useState } from 'react'
import { survey } from './data/survey'

type Phase = 'choose' | 'searching' | 'found'

export default function App() {
  const [name, setName] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('choose')
  const [masked, setMasked] = useState(false)

  // 查找中 → 5 秒后出结果
  useEffect(() => {
    if (phase !== 'searching') return
    const t = window.setTimeout(() => setPhase('found'), survey.searchMs)
    return () => window.clearTimeout(t)
  }, [phase])

  // 结果页先"逐行加载"，再打码
  useEffect(() => {
    if (phase !== 'found') return
    const t = window.setTimeout(() => setMasked(true), survey.revealMs)
    return () => window.clearTimeout(t)
  }, [phase])

  if (phase === 'choose') {
    return (
      <main className="stage">
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault()
            if (name) setPhase('searching')
          }}
        >
          <h1 className="title">{survey.title}</h1>
          <p className="hint">{survey.hint}</p>

          <fieldset className="options">
            <legend className="sr-only">{survey.title}</legend>
            {survey.options.map((item) => (
              <label
                key={item}
                className={`option${name === item ? ' is-picked' : ''}`}
              >
                <input
                  type="radio"
                  name="name-choice"
                  value={item}
                  checked={name === item}
                  onChange={() => setName(item)}
                />
                <span className="option__mark" aria-hidden="true" />
                <span className="option__text">{item}</span>
              </label>
            ))}
          </fieldset>

          <button className="btn btn--primary" type="submit" disabled={!name}>
            {survey.submitText}
          </button>
        </form>
      </main>
    )
  }

  if (phase === 'searching') {
    return (
      <main className="stage">
        <div className="card card--center">
          <div className="radar" aria-hidden="true">
            <span className="radar__ring" />
            <span className="radar__ring radar__ring--2" />
            <span className="radar__dot" />
          </div>
          <h1 className="title title--search">
            正在查找<strong>{name}</strong>的信息
          </h1>
          <p className="dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </p>
          <p className="hint hint--center">请稍候，正在比对数据库…</p>
        </div>
      </main>
    )
  }

  return (
    <main className="stage">
      <div className="card">
        <h1 className="title title--small">
          已查找出<strong>{name}</strong>的信息
        </h1>

        <dl className={`profile${masked ? ' is-masked' : ''}`}>
          <div className="profile__row">
            <dt>名字</dt>
            <dd>{name}</dd>
          </div>
          <div className="profile__row">
            <dt>身高</dt>
            <dd>{survey.profile.height}</dd>
          </div>
          <div className="profile__row">
            <dt>所在地址</dt>
            <dd>{masked ? <mark>已打码</mark> : <span className="skeleton" />}</dd>
          </div>
          <div className="profile__row">
            <dt>所在班级</dt>
            <dd>{masked ? <mark>已打码</mark> : <span className="skeleton" />}</dd>
          </div>
          <div className="profile__row">
            <dt>快手号</dt>
            <dd>{masked ? <mark>已打码</mark> : <span className="skeleton" />}</dd>
          </div>
        </dl>

        {masked && (
          <div className="alert" role="status">
            <strong>查询被拦截</strong>
            <span>
              该结果包含住址、学校班级与社交账号，涉及个人隐私，已自动打码。
            </span>
          </div>
        )}

        <button
          className="btn btn--ghost"
          type="button"
          onClick={() => {
            setMasked(false)
            setName(null)
            setPhase('choose')
          }}
        >
          重新选择
        </button>
      </div>
    </main>
  )
}
