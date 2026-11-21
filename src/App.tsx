import { useState } from 'react'
import { survey } from './data/survey'

export default function App() {
  const [picked, setPicked] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  if (submitted && picked) {
    return (
      <main className="stage">
        <div className="card card--done">
          <span className="done-mark" aria-hidden="true">
            ✓
          </span>
          <h1 className="done-title">{survey.thanks}</h1>
          <p className="done-pick">
            你选的是 <strong>{picked}</strong>
          </p>
          <button
            className="btn btn--ghost"
            type="button"
            onClick={() => setSubmitted(false)}
          >
            重新选择
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="stage">
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault()
          if (picked) setSubmitted(true)
        }}
      >
        <p className="kicker">{survey.kicker}</p>
        <h1 className="title">{survey.title}</h1>
        <p className="hint">{survey.hint}</p>

        <fieldset className="options">
          <legend className="sr-only">{survey.title}</legend>
          {survey.options.map((name) => (
            <label
              key={name}
              className={`option${picked === name ? ' is-picked' : ''}`}
            >
              <input
                type="radio"
                name="name-choice"
                value={name}
                checked={picked === name}
                onChange={() => setPicked(name)}
              />
              <span className="option__mark" aria-hidden="true" />
              <span className="option__text">{name}</span>
            </label>
          ))}
        </fieldset>

        <button className="btn btn--primary" type="submit" disabled={!picked}>
          {survey.submitText}
        </button>
        <p className="footnote">
          {picked ? `已选择：${picked}` : '请先选择一项'}
        </p>
      </form>
    </main>
  )
}
