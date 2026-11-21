/**
 * 整页内容都在这里，改完提交即可。
 */
export const survey = {
  title: '请选择你的名字',
  hint: '下面三个选项，只能选一个。',
  options: ['鲁中彪', '鲁中杰', '鲁建国'],
  submitText: '确定',

  // 查找动画停留时长（毫秒）
  searchMs: 5000,

  // ── 结果页字段 ──
  // 冒号后面留空，你自己在引号里填；不填就显示成一条空的横线。
  profile: {
    height: '', // 例：'161cm'
    address: '',
    className: '',
    kuaishou: '',
  },
}
