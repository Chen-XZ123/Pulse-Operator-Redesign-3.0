# WeCom 正式身份、扫码签到与微信小程序进入链路可行性研究

> 调研日期：2026-08-09
> 调研范围：Classroom Tool MVP 教师反馈 F02
> 来源范围：仅使用企业微信开发者中心与微信开放文档的一手资料
> 结论性质：技术可行性结论；不代表学校已经提供企业微信租户、学生账号、通讯录权限或小程序主体资质
> 现行产品决定（2026-08-14 一致性修订）：ADR-0010 已选择企业微信内响应式 Web；OAuth callback 只建立 Account 会话，学生阅读用途说明后显式 Check-In 才产生签到。本文中小程序“登录后签到”是历史候选链路研究，不是当前命令契约。

## 结论

**可以使用企业微信成员身份绑定正式学生身份，也可以让课堂二维码打开小程序并完成签到；但腾讯文档没有提供“企业微信网页/扫码登录成功后，把该登录态自动继承给微信小程序”的原生能力。**

可行性受以下条件约束：

1. 学生必须是学校企业微信租户中的成员，并在关联应用的可见范围内；企业微信 `UserID` 只证明其为该企业成员，不天然等于学校学号，仍需由学校目录或花名册提供受控映射。
2. 若小程序运行在企业微信中，可通过 `wx.qy.login` 取得临时 code，再由服务端 `jscode2session` 换取该企业中的 `corpid`、`userid` 与 `session_key`。
3. 若同一小程序运行在普通微信中，则使用微信 `wx.login` / `auth.code2Session`，取得的是小程序 `OpenID`（以及满足条件时的 `UnionID`），不是企业微信 `UserID`。两套 code、接口和账号语义不同。
4. 企业微信网页可以通过 `ww.launchMiniprogram` 打开已关联到同一企业工作台的小程序；微信侧也可用小程序码、URL Link 或 URL Scheme 打开已发布的小程序。但是“打开小程序”只是导航，不会把前一页面的 OAuth 登录态变成小程序登录态。
5. 在当时的小程序候选中，较可行的链路是：**学生用企业微信扫描课堂码 → 直接进入关联小程序 → 小程序执行企业微信登录 → 用户明确发起业务签到 → 服务端验证身份、课程和短期票据后记录签到。** 不建议先完成一个网页签到，再自动跳转并尝试继承登录态。该候选已被现行响应式 Web 决定取代。

现行 MVP 选择移动 Web：企业微信 OAuth 实现企业微信内的免密码身份认证，然后学生在同一 Web 显式 Check-In；OAuth 不自动产生签到。MVP 不同时建设微信小程序链路。

## 四类能力必须区分

### 1. 企业微信 OAuth：企业微信内网页获取成员身份

企业微信官方说明，企业微信终端内打开的网页可以通过 OAuth 取得成员身份，免去再次登录。OAuth 回调携带一次性 code，后端消费 code 后可以获得企业成员的 `corpid`、`userid`；非企业成员只能得到对当前服务商唯一的 `openid`。可信回调域名必须预先配置。[企业微信：网页授权开始开发](https://developer.work.weixin.qq.com/document/path/91119)；[构造网页授权链接](https://developer.work.weixin.qq.com/document/path/91120)；[获取访问用户身份](https://developer.work.weixin.qq.com/document/path/91121)

这适合“企业微信内移动 Web 免登录”，但有两个边界：

- `userid` 是企业内成员标识，不是由接口自动验证的学校学号；要称为“正式学生身份”，学校必须确认企业微信成员目录与教务/花名册之间的权威映射。
- 非企业成员返回的 `openid` 不能据此认定为学校正式学生。

### 2. 企业微信 Web 登录/扫码登录：网站登录，不是课堂签到协议

企业微信提供 Web 登录组件和登录链接。桌面浏览器可显示企业微信扫码登录，成功后把 `auth code` 返回网站；企业微信内置 WebView 则使用 OAuth。该能力解决的是“网站如何登录企业微信成员”，并不会自动产生某一课程的签到记录。[企业微信：Web 登录组件](https://developer.work.weixin.qq.com/document/path/98174)

课堂签到仍需 Classroom Tool 自己定义：二维码携带不可猜测、短期有效且绑定课程会话的票据；后端同时验证身份、会话状态、票据有效期和幂等性，才写入签到记录。不能把“成功扫描企业微信登录二维码”直接等同于“课堂已签到”。

### 3. 微信小程序与企业微信小程序：同一代码可运行，但账号体系不同

企业微信文档说明，微信小程序可以关联到企业微信并出现在工作台；同一小程序在微信端和企业微信端运行时，登录流程不同：微信端由微信派发和验证 code，企业微信端由企业微信派发和验证 code。[企业微信：开发前须知](https://developer.work.weixin.qq.com/document/path/92455)；[小程序关联到企业微信](https://developer.work.weixin.qq.com/document/path/92370)；[企业微信小程序登录流程](https://developer.work.weixin.qq.com/document/path/96961)

在企业微信端，小程序调用 `wx.qy.login` 取得五分钟有效的临时 code，后端再调用企业微信 `jscode2session`，得到当前企业中的 `corpid`、`userid` 和 `session_key`。官方明确要求 access token 必须来自与小程序关联的企业微信应用。[`wx.qy.login`](https://developer.work.weixin.qq.com/document/path/92388)；[企业微信 `code2Session`](https://developer.work.weixin.qq.com/document/path/91507)

在普通微信端，小程序调用 `wx.login`，再由服务端调用微信 `auth.code2Session`，得到 `OpenID`、满足条件时的 `UnionID` 和 `session_key`。临时 code 只能使用一次。[微信：小程序登录](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/login.html)；[微信：`wx.login`](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/login/wx.login.html)

因此：

- 普通微信 `OpenID` 不能直接充当学校企业微信 `UserID`；
- 企业微信网页 OAuth code、企业微信小程序 code、普通微信小程序 code 不能混用；
- 若要同时支持微信与企业微信环境，后端必须明确区分身份提供方，并建立经学校批准的账号绑定规则。

企业微信确有 `userid` 与 `openid` 互换接口，但官方把它限定为企业支付、企业红包和付款结果查询场景；不能将它当作通用的企业微信到普通微信小程序 SSO 桥。[企业微信：`userid` 与 `openid` 互换](https://developer.work.weixin.qq.com/document/path/96261)

### 4. 打开/跳转小程序：能导航，但不会自动继承登录态

企业微信网页可以调用 `ww.launchMiniprogram` 打开小程序，但官方限制包括：页面必须以应用身份注册；网页应用与目标小程序属于同一企业；目标小程序已经关联到该企业工作台。[企业微信：跳转到小程序](https://developer.work.weixin.qq.com/document/path/93098)

微信侧可以用小程序码、URL Link 或 URL Scheme 打开已发布的小程序及指定页面。URL Link 适用于短信、邮件、网页和微信内等入口；URL Scheme 在部分设备/浏览器可能出现中间页、系统询问或跳转限制。[微信：获取不限制的小程序码](https://developers.weixin.qq.com/miniprogram/dev/server/API/qrcode-link/qr-code/api_getunlimitedqrcode)；[获取 URL Link](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/url-link.html)；[获取 URL Scheme](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/url-scheme.html)

官方“获取不限制的小程序码”接口允许用最多 32 个可见字符的 `scene` 将业务参数传给小程序，但生成的码永久有效。因此课堂码中只能放服务端签发的不透明短期 join ticket，不能放姓名、学号或 `userid`；有效期必须由 Classroom Tool 服务端执行，不能把二维码图片本身当作会过期的凭证。

上述文档把“跳转/打开”和“小程序登录”定义为不同能力。官方资料没有说明网页 OAuth 会话可自动兑换或继承为小程序登录态。因此，如果产品确实采用“网页身份校验 → 打开小程序”，Classroom Tool 必须自己签发一次性、短时、限定目标会话的 handoff ticket；小程序启动后仍执行自身平台登录，再由后端把 handoff ticket 与已验证身份配对。不得在 URL/path 中携带长期登录令牌、企业微信 access token、姓名或学号。

## 调研时的候选链路（已被 ADR-0010 取代）

以下三项只记录 2026-08-09 调研时的小程序/移动 Web 比较，不是现行产品选项。现行 MVP 已由 ADR-0010 固定为企业微信内响应式 Web，并把认证与 Check-In 分成两个命令边界。

### 历史候选 A：企业微信扫码直接进入小程序

```text
教师启动课堂会话
  → 服务端签发短期 join ticket
  → 生成指向小程序 join 页面的小程序码
学生使用企业微信扫码
  → 小程序读取 join ticket
  → wx.qy.login
  → 后端用 code2Session 验证 corpid/userid
  → 后端建立 Account 会话，不写签到
  → 学生阅读用途说明并显式发起 Check-In
  → 后端验证课程资格、join ticket 和会话/入口状态后幂等写入
  → 返回 active waiting，并按当前活动资格路由 Lobby
```

优点是入口、登录和签到都在一个客户端内完成，没有跨网页/小程序的会话交接。前提是学校能把学生纳入企业微信成员目录、关联小程序与企业应用，并向项目提供所需的后台配置和接口权限。

### 历史候选 B：企业微信内移动 Web（形态被采用，旧命令顺序已修订）

```text
学生使用企业微信扫描普通网页二维码
  → 企业微信 OAuth 静默取得成员 userid
  → 后端建立 Account 会话，不写签到
  → 学生阅读用途说明并显式发起 Check-In
  → 后端验证课程资格、join ticket 和会话/入口状态后幂等写入
  → 进入 active waiting，并按当前活动资格路由 Lobby
```

这适合 MVP 选择移动 Web 的情况，工作量低于同时开发小程序；不应再增加“签到后自动打开小程序”，否则 MVP 实际上同时维护两个学生端和一次跨端会话交接。

### 历史候选 C：先网页签到，再自动进入小程序（未采用）

技术上可以在满足企业微信 JS-SDK 限制时从网页调用 `ww.launchMiniprogram`，并用一次性 handoff ticket 关联前后两段会话；但小程序仍需单独登录。这会增加失败恢复、重复签到、票据泄漏、客户端兼容和客服处理成本，对 MVP 没有明显收益。

## 现行方案仍需学校与接入实施确认

1. **扫码客户端**：正式路径是否要求学生必须使用企业微信扫码；普通微信 `OpenID` 不能据此认定正式学生身份。
2. **成员覆盖率**：所有目标学生是否已经是同一学校企业微信租户中的成员，并处于响应式 Web 对应企业应用的可见范围内。
3. **权威映射**：`corpid + userid` 与学号/课程花名册由哪个学校系统提供和维护；停用、转班、退课多久传播。
4. **校方配置**：学校能否提供 CorpID、自建/代开发应用、可信域名、应用 Secret 的安全托管和必要接口权限；小程序主体、工作台关联不再是现行 MVP 前置。
5. **异常回退**：无企业微信账号、账号未同步、换机、扫码客户端错误、网络中断和身份停用时，是否允许教师发放受审计的临时入场凭证。

## 建议写入上游文档的表述

> 正式身份接入优先验证学校企业微信成员身份。现行 MVP 使用企业微信内响应式 Web：OAuth callback 验证 `corpid + userid`并建立 Account 会话，不消费课堂 Join Ticket、不写签到；学生阅读用途说明后显式 Check-In，服务端再原子校验 Account、课程花名册资格、Ticket 和会话/入口状态并幂等记录签到。扫码、跳转和 OAuth 均不等于签到；MVP 不同时建设小程序链路。正式承诺以前必须由学校确认企业微信成员覆盖、目录映射、应用权限和可信域名。

## 来源清单

以下来源均于 **2026-08-09** 访问：

- 企业微信开发者中心：[网页授权开始开发](https://developer.work.weixin.qq.com/document/path/91119)
- 企业微信开发者中心：[构造网页授权链接](https://developer.work.weixin.qq.com/document/path/91120)
- 企业微信开发者中心：[获取访问用户身份](https://developer.work.weixin.qq.com/document/path/91121)
- 企业微信开发者中心：[Web 登录组件](https://developer.work.weixin.qq.com/document/path/98174)
- 企业微信开发者中心：[小程序开发前须知](https://developer.work.weixin.qq.com/document/path/92455)
- 企业微信开发者中心：[小程序关联到企业微信](https://developer.work.weixin.qq.com/document/path/92370)
- 企业微信开发者中心：[小程序登录流程](https://developer.work.weixin.qq.com/document/path/96961)
- 企业微信开发者中心：[`wx.qy.login`](https://developer.work.weixin.qq.com/document/path/92388)
- 企业微信开发者中心：[`code2Session`](https://developer.work.weixin.qq.com/document/path/91507)
- 企业微信开发者中心：[跳转到小程序](https://developer.work.weixin.qq.com/document/path/93098)
- 微信开放文档：[小程序登录](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/login.html)
- 微信开放文档：[`wx.login`](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/login/wx.login.html)
- 微信开放文档：[获取不限制的小程序码](https://developers.weixin.qq.com/miniprogram/dev/server/API/qrcode-link/qr-code/api_getunlimitedqrcode)
- 微信开放文档：[获取 URL Link](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/url-link.html)
- 微信开放文档：[获取 URL Scheme](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/url-scheme.html)
- 企业微信开发者中心：[`userid` 与 `openid` 互换](https://developer.work.weixin.qq.com/document/path/96261)
