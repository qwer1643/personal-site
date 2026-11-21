import { site } from '../data/site'
import { useReveal } from '../hooks/useReveal'

export default function About() {
  const { ref, visible } = useReveal<HTMLDivElement>()

  return (
    <section className="section" id="about">
      <div className="shell">
        <div ref={ref} className={`reveal${visible ? ' is-visible' : ''}`}>
          <header className="section__head">
            <p className="section__index">01</p>
            <h2 className="section__title">关于我</h2>
          </header>

          <div className="about">
            <div className="about__text">
              {site.about.paragraphs.map((p) => (
                <p key={p.slice(0, 12)}>{p}</p>
              ))}
            </div>

            <dl className="facts">
              {site.about.facts.map((f) => (
                <div className="facts__row" key={f.k}>
                  <dt>{f.k}</dt>
                  <dd>{f.v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  )
}
