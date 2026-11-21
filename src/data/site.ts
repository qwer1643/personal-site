/**
 * 全站文案都在这个文件里 —— 改完保存，页面就变了。
 * 带 TODO 的地方是需要你替换成自己信息的地方。
 */

export type Social = {
  label: string
  handle: string
  href: string
}

export type Project = {
  title: string
  summary: string
  tags: string[]
  year: string
  href?: string
  repo?: string
  featured?: boolean
}

export type SkillGroup = {
  name: string
  items: string[]
}

export const site = {
  // TODO: 换成你的名字 / 昵称
  name: '你的名字',
  // TODO: 一句话身份，例如「前端工程师」「独立开发者」
  role: '前端工程师 · 独立开发者',
  // TODO: 一句话定位，出现在首屏最大那行字下面
  tagline: '把复杂的问题，做成简单的界面。',
  // TODO: 一句话自我介绍（首屏副标题）
  intro:
    '我关注 Web 界面、性能与可维护性，喜欢把想法尽快做成能点开的东西。目前在做一些独立项目，也接少量合作。',
  location: '中国 · 上海',
  email: 'hi@example.com',
  // TODO: 换成你的社交账号，删掉不需要的
  socials: [
    { label: 'GitHub', handle: '@yourname', href: 'https://github.com/' },
    { label: 'X', handle: '@yourname', href: 'https://x.com/' },
    { label: '邮箱', handle: 'hi@example.com', href: 'mailto:hi@example.com' },
  ] satisfies Social[],

  about: {
    paragraphs: [
      '我做了几年 Web 前端，主要和 React 生态打交道。喜欢先想清楚问题，再决定用多重的工具——大多数页面并不需要一个庞大的框架，但需要一个清楚的页面结构。',
      '工作之外，我会写一些小工具：有的给自己用，有的只是想知道「这件事能不能做得更简单」。这个站点就是其中之一。',
    ],
    facts: [
      { k: '现在', v: '独立开发，接少量前端与设计合作' },
      { k: '关注', v: 'Web 性能、可访问性、交互细节' },
      { k: '工具', v: 'TypeScript / React / Vite / CSS' },
      { k: '坐标', v: '中国 · 上海（UTC+8）' },
    ],
  },

  // TODO: 换成你真正的作品，没有的可以删掉
  projects: [
    {
      title: '作品集站点',
      summary:
        '一个纯前端、无后端的个人主页。首屏动画、滚动揭示和响应式布局都是手写的，没有引入 UI 框架。',
      tags: ['React', 'Vite', 'CSS'],
      year: '2026',
      href: '#',
      repo: '#',
      featured: true,
    },
    {
      title: '数据看板',
      summary:
        '把内部报表从 Excel 搬到浏览器：筛选、聚合、导出，一个页面里完成。首次加载 120 KB 以内。',
      tags: ['TypeScript', 'ECharts', 'REST'],
      year: '2025',
      href: '#',
      featured: true,
    },
    {
      title: '组件库',
      summary:
        '一个只做基础控件的开源组件库：可访问性优先，零运行时依赖，样式全部用 CSS 变量暴露。',
      tags: ['开源', 'Design System', 'a11y'],
      year: '2025',
      repo: '#',
    },
  ] satisfies Project[],

  skills: [
    { name: '语言', items: ['TypeScript', 'JavaScript', 'CSS', 'HTML', 'Python'] },
    { name: '框架与库', items: ['React', 'Vite', 'Next.js', 'Node.js'] },
    { name: '工程', items: ['Git', 'CI/CD', '性能优化', '可访问性'] },
    { name: '设计', items: ['Figma', '交互原型', '排版'] },
  ] satisfies SkillGroup[],
}
