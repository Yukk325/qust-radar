export const LIFE_CATEGORIES = ['城市活动','展览演出','运动户外','学生优惠','本地生活'];

// Match the activity itself. A notice is a publication format, and an international scope is a region.
const topicRules = [
  ['保研推免', /推免|保研|免试.*研究生/],
  ['学生优惠', /学生票|学生优惠|教育优惠|学生认证.*优惠|(?:学生|大学生).{0,12}(?:折扣|半价|免费授权)/],
  ['奖学金评优', /奖学金|助学金|评优|优秀毕业生|标兵/],
  ['志愿活动', /志愿|支教|西部计划|\bvolunteer\b/i],
  ['科研项目', /暑期科研|线上科研|科研训练|科研实践|科研实习|研究助理|summer students?hip|summer student programme|research internship/i],
  ['实习就业', /招聘|就业|实习|双选|勤工助学|\binternships?\b/i],
  ['交流交换', /交换生|访学|出国|赴.*(?:大学|境外|国外)|联合培养|(?:国际|短期|寒假|暑期|海外)交流|交流.*项目|留学/],
  ['运动户外', /马拉松|定向赛|全民健身|户外徒步|健步走|体育场馆|骑行活动/],
  ['竞赛比赛', /竞赛|大赛|比赛|挑战杯|创业赛/],
  ['展览演出', /作品展|特展|艺术展|展览|演唱会|音乐会|音乐剧|舞台剧|话剧|演出|脱口秀/],
  ['城市活动', /市集|海鸥季|节庆活动|文旅活动|读书会|图书馆.*活动|非遗.*(?:体验|活动)/],
  ['研学实践', /研学|社会实践|实践活动|夏令营|冬令营|实训/],
  ['讲座培训', /讲座|论坛|培训|宣讲|研讨会|报告会|工作坊|公益课/]
];

export function classifyTitle(title, fallback='通知公告') {
  return topicRules.find(([, pattern]) => pattern.test(title || ''))?.[0] || fallback || '通知公告';
}

export function categoryOf(item) {
  return !item.category || item.category === '通知公告'
    ? classifyTitle(item.title, item.category)
    : item.category;
}

export function matchesCategory(item, category) {
  return categoryOf(item) === category || item.relatedCategories?.includes(category) === true;
}
