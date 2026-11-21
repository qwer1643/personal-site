import { site } from '../data/site'
import { useReveal } from '../hooks/useReveal'

export default function Projects() {
  const { ref, visible } = useReveal<HTMLDivElement>()

  return (
    <section className="section" id="work">
      <div className="shell">
        <div ref={ref} className={`reveal${visible ? ' is-visible' : ''}`}>
          <header className="section__head">
            <p className="section__index">02</p>
            <h2 className="section__title">作品</h2>
          </header>

          <ul className="projects">
            {site.projects.map((p) => (
              <li className={`card${p.featured ? ' card--wide' : ''}`} key={p.title}>
                <div className="card__top">
                  <span className="card__year">{p.year}</span>
                  {p.featured && <span className="card__badge">精选</span>}
                </div>

                <h3 className="card__title">{p.title}</h3>
                <p className="card__summary">{p.summary}</p>

                <ul className="tags" aria-label="技术栈">
                  {p.tags.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>

                <div className="card__links">
                  {p.href && (
                    <a href={p.href} rel="noreferrer noopener">
                      查看项目 <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  {p.repo && (
                    <a href={p.repo} rel="noreferrer noopener">
                      源码 <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
