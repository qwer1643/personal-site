import { site } from '../data/site'
import { useReveal } from '../hooks/useReveal'

export default function Skills() {
  const { ref, visible } = useReveal<HTMLDivElement>()

  return (
    <section className="section" id="skills">
      <div className="shell">
        <div ref={ref} className={`reveal${visible ? ' is-visible' : ''}`}>
          <header className="section__head">
            <p className="section__index">03</p>
            <h2 className="section__title">技能</h2>
          </header>

          <div className="skills">
            {site.skills.map((group) => (
              <div className="skills__group" key={group.name}>
                <h3>{group.name}</h3>
                <ul>
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
