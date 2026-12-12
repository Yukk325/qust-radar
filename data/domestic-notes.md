# 国内校外机会扩展核验（2026-11-29）

本批共10条：9条常设入口，1条明确归档的2026赛事。常设入口统一使用ongoing、有条件参与、deadline=null；它只表示有可追溯的服务渠道，不表示任何一批活动、课程、职位当前一定在报名。未生成2027比赛、实习或培训通知。没有登录、报名、提交简历或发送消息。

## 资格与费用依据

| 记录 | 资格依据及限制 |
| --- | --- |
| 国家就业招聘 | 官方全国大学生平台，面向大学生与毕业生；岗位学历、专业、毕业届别和工作地点逐个核对。没有把全国入口解释为任意职位都接受本科生/研究生。 |
| 国家实习栏目 | 官方独立实习栏目，覆盖多个职位类别；申请者须按岗位核对在读学历、专业、到岗与实习周期。动态职位数在未登录公开页显示占位符，没有编造在招数量。 |
| 公益就业指导课 | 学信网专题的公开HTML中sykz.obj明确全体用户可免费反复观看。以常设课程为对象，不将旧录播算作新直播。 |
| 能力素质测评 | 同专题nlzc.jy.obj明确全体用户可通过学信网账号免费测评，链接survey/index.action。本次只读取公开介绍，没有登录测评。 |
| 宏志线上培训 | 同专题nlzc.ts.obj明确全体在校生及毕业三年内大学生可使用学信网账号免费学习。线上资格不能套用于有名额限制的线下基地。 |
| 青岛艺术夜校 | 青岛政务网2026-03-31官方介绍：公益艺术培训，艺术夜校分阶段招生，兼顾年轻群体；没有具体年龄或当期名额，因此明确要求按当期招生核对。未误收未成年人寒暑假班或老年大学。 |
| 青岛文化馆展览 | 同日政府介绍明确展览向市民开放、无需门票，提供主馆及非遗主题馆地址。具体展期与开放安排需官方公众号确认。 |
| 青图荐购 | 政府2025-04-03长期活动说明：持青岛地区成人通借通还读者证可荐购合规新书并免费借阅；单价、365天额度、读者证数量、品类限制已写入数据。该页较旧，当前服务应致电85012822确认，不编造未来场次。 |
| 志愿山东 | 2026-11-12官方迁移公告面向广大志愿者开放微信小程序注册。个人项目仍需核对年龄、技能、时间、地点和名额；志愿服务没有写成受薪实习。 |
| 文明实践大赛 | 官方转发正文明确全国全日制在校大学生、团队不超过5人，本科组含研究生；2026-08-31截止，因此archived/历史参考。主办高校发起的全国赛事不等同其他高校校内专属比赛。未见收费说明，不自动标免费。 |

## 真实读取记录及来源注册

1. https://admin.ncss.cn/student/jobs/internindex.html ：2026-11-29 Python urllib只读GET 200，约102439字符，标题“实习岗位-国家大学生就业服务平台”。网页工具亦能读取官方导航、筛选和版权。注册为listing来源，但未登录公开HTML不提供实时职位数据，抓取器应保留渲染或解析失败状态，不能将空列表解释成没有岗位。
2. https://admin.ncss.cn/student/jobs/index.html ：官方网页工具读取完整职位检索页面。版权为教育部学生服务与素质发展中心。与上一入口同主机，避免重复注册。
3. https://xz.chsi.com.cn/xz/zt/jqzynl.shtml ：2026-11-29 Python urllib只读GET 200，约113068字符。可直接读取内嵌公开页面数据里的免费与资格文本；普通网页文本抽取显示Vue占位符时，不应误认为内容已不存在。注册为page来源。
4. https://qdwmsj.qingdao.gov.cn/html/dongtaitongzhi/2026/1112/11844.html ：PowerShell Invoke-WebRequest只读GET 200，读取到完整关停/迁移说明。
5. https://qdwmsj.qingdao.gov.cn/html/shijianzixun/2026/0302/10721.html ：PowerShell只读GET 200，读取到完整竞赛征集、全国对象、研究生组别与8月31日截止。该路径和qdzyfw主机公开索引指向相同内容，以成功GET的qdwmsj链接入库。
6. 青岛政务网文化馆、荐购官方页面：官方搜索索引提供全文和页面日期；本环境Python GET遭遇SSL UNEXPECTED_EOF_WHILE_READING，网页open超时。核验只据其官方索引正文，不声称直接GET成功，也不推测站点已经关闭。为避免将当前无法直接读取的主机伪装为可正常同步源，未注册到sources。
7. qdwmsj旧云平台官方宣布2026-12-30关停，11月15日起已停止注册。因此仅用其公告作为“志愿山东”迁移和历史赛事证据，不注册成未来抓取源，更不能引导用户到旧平台注册。

sources仅纳入2个已成功直接GET的官方主机，低于最多4个限制。10条记录的sourceUrl共涉及4个官方主机：admin.ncss.cn、xz.chsi.com.cn、www.qingdao.gov.cn、qdwmsj.qingdao.gov.cn。没有将第三方聚合页、商业转载、百科或其他大学校内专属通知作为依据。

## 原文链接

- 招聘：https://admin.ncss.cn/student/jobs/index.html
- 实习：https://admin.ncss.cn/student/jobs/internindex.html
- 学职专题：https://xz.chsi.com.cn/xz/zt/jqzynl.shtml
- 夜校及文化服务：https://www.qingdao.gov.cn/zwgk/xxgk/whly/gkml/gzxx/202603/t20260331_10550106.shtml
- 展览介绍：https://www.qingdao.gov.cn/ywdt/bmdt/202603/t20260331_10550106.shtml
- 荐购借阅：https://www.qingdao.gov.cn/zwgk/xxgk/whly/gkml/gzxx/202504/t20250403_9233438.shtml
- 志愿平台迁移：https://qdwmsj.qingdao.gov.cn/html/dongtaitongzhi/2026/1112/11844.html
- 全国赛事归档：https://qdwmsj.qingdao.gov.cn/html/shijianzixun/2026/0302/10721.html

publishedAt只填写公开页面明确显示的发布日期；常设网页未显示清晰日期则为null。verified指内容与官方公开依据相符，不能理解为每个岗位和班次已经独立审核或实时开放。

