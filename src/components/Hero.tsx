import { site } from '../data/site'

export default function Hero() {
  // 首屏不用 JS 驱动的揭示动画：它必须立刻可见，
  // 入场效果交给 CSS animation（不依赖脚本，任何情况下都会自己跑完）。
  return (
    <section className="section hero" id="top">
      <div className="shell">
        <div className="hero__reveal">
          <p className="eyebrow">
            <span className="dot" aria-hidden="true" />
            {site.location} · 接受合作
          </p>

          <h1 className="hero__title">
            <span className="hero__hello">你好，我是</span>
            <span className="hero__name">{site.name}</span>
          </h1>

          <p className="hero__role">{site.role}</p>
          <p className="hero__tagline">{site.tagline}</p>
          <p className="hero__intro">{site.intro}</p>

          <div className="hero__actions">
            <a className="btn btn--primary" href="#work">
              看看我做的
              <span aria-hidden="true">→</span>
            </a>
            <a className="btn btn--ghost" href={`mailto:${site.email}`}>
              发邮件给我
            </a>
          </div>
        </div>

        <div className="hero__visual" aria-hidden="true">
          <div className="orb" />
          <div className="orb orb--ring" />
        </div>
      </div>
    </section>
  )
}
