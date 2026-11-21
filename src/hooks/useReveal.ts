import { useEffect, useRef, useState } from 'react'

/**
 * 元素进入视口时加 .is-visible，配合 CSS 做滚动揭示。
 * 只观察一次，避免来回滚动反复触发。
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return

    // 尊重「减少动效」偏好，直接显示
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true)
            io.disconnect()
          }
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.12 },
    )

    io.observe(node)

    // 保险丝：观察器因任何原因没回调（老内核、异常布局），1.5s 后强制显示
    const fallback = window.setTimeout(() => setVisible(true), 1500)

    return () => {
      io.disconnect()
      window.clearTimeout(fallback)
    }
  }, [])

  return { ref, visible }
}
