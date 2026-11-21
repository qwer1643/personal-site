import { useEffect, useState } from 'react'
import { survey } from './data/survey'

type Phase = 'choose' | 'searching' | 'found'

/** 空值渲染成一条横线占位，等你去 survey.ts 里填 */
function Value({ text }: { text: string }) {
  if (text) return <>{text}</>
  return <span className="blank" aria-label="待填写" />
}

export default function App() {
  const [name, setName] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('choose')

  useEffect(() => {
    if (phase !== 'searching') return
    const t = window.setTimeout(() => setPhase('found'), survey.searchMs)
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

        <dl className="profile">
          <div className="profile__row">
            <dt>名字</dt>
            <dd>{name}</dd>
          </div>
          <div className="profile__row">
            <dt>身高</dt>
            <dd>
              <Value text={survey.profile.height} />
            </dd>
          </div>
          <div className="profile__row">
            <dt>所在地址</dt>
            <dd>
              <Value text={survey.profile.address} />
            </dd>
          </div>
          <div className="profile__row">
            <dt>所在班级</dt>
            <dd>
              <Value text={survey.profile.className} />
            </dd>
          </div>
          <div className="profile__row">
            <dt>快手号</dt>
            <dd>
              <Value text={survey.profile.kuaishou} />
            </dd>
          </div>
        </dl>

        <button
          className="btn btn--ghost"
          type="button"
          onClick={() => {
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
