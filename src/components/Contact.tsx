import { site } from '../data/site'
import { useReveal } from '../hooks/useReveal'

export default function Contact() {
  const { ref, visible } = useReveal<HTMLDivElement>()

  return (
    <section className="section section--contact" id="contact">
      <div className="shell">
        <div ref={ref} className={`reveal${visible ? ' is-visible' : ''}`}>
          <header className="section__head">
            <p className="section__index">04</p>
            <h2 className="section__title">联系</h2>
          </header>

          <div className="contact">
            <div className="contact__lead">
              <p className="contact__big">有想法，或者只是想打个招呼？</p>
              <p className="contact__sub">
                写封邮件给我，通常一天内回复。合作、提问、指正都欢迎。
              </p>
              <a className="btn btn--primary" href={`mailto:${site.email}`}>
                {site.email}
                <span aria-hidden="true">→</span>
              </a>
            </div>

            <ul className="socials">
              {site.socials.map((s) => (
                <li key={s.label}>
                  <a href={s.href} rel="noreferrer noopener">
                    <span className="socials__label">{s.label}</span>
                    <span className="socials__handle">{s.handle}</span>
                    <span className="socials__arrow" aria-hidden="true">
                      ↗
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
