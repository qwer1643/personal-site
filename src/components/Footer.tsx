import { site } from '../data/site'

export default function Footer() {
  return (
    <footer className="footer">
      <div className="shell footer__inner">
        <p>
          © {new Date().getFullYear()} {site.name}
        </p>
        <p className="footer__meta">
          <a href="#top">回到顶部 ↑</a>
          <span aria-hidden="true">·</span>
          <span>React + Vite 构建</span>
        </p>
      </div>
    </footer>
  )
}
