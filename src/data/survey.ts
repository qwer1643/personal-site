/**
 * 这个文件就是整页的全部内容，改这里再提交即可。
 */
export const survey = {
  title: '请选择你的名字',
  hint: '下面三个选项，只能选一个。',
  options: ['鲁中彪', '鲁中杰', '鲁建国'],
  submitText: '确定',

  // 查找动画停留时长（毫秒）
  searchMs: 5000,
  // 结果页逐行"加载"的时长（毫秒），之后打码
  revealMs: 1400,

  profile: {
    height: '161cm',
    // 以下三项在页面上始终显示为「已打码」——不填真实住址/班级/账号
    address: '已打码',
    className: '已打码',
    kuaishou: '已打码',
  },
}
