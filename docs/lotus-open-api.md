# Lotus 对外开放接口（邀请码一键开户）

供外部系统对接：传入 **Real-API 邀请码**，一次调用同时完成：

1. 创建莲花成长体激活码  
2. 创建 Real-API 平台账号与 API Key  
3. 绑定邀请关系（`invited_by`），并向邀请人发放注册奖励  

无需 Lotus 登录。

**线上域名：** [https://real-api.yunfm.cn](https://real-api.yunfm.cn/)

**鉴权：** `Authorization: Bearer <固定Token>`

**Content-Type：** `application/json`

**固定 Token（与代码 `config.LOTUS_ACTIVATION_OPEN_TOKEN` 一致）：**

```text
v1_lotus_act_8Km2NpQ9xR4wY7cH3dJ6sU1aV5zE0bF9qM2tX7nP4kY8
```

> Token 请妥善保管，勿泄露到前端或公开仓库。更换请改 `python_api/config.py` 中 `LOTUS_ACTIVATION_OPEN_TOKEN` 并重启服务。

**统一响应格式：**

```json
{
  "code": 1,
  "msg": "说明文案",
  "data": {},
  "time": 1710000000
}
```

| 字段 | 说明 |
| --- | --- |
| `code` | `1` 成功；`0` 失败 |
| `msg` | 提示信息 |
| `data` | 业务数据 |
| `time` | Unix 时间戳（秒） |

---

## 接口列表

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/lotus/activationCode/openRegisterByInvite` | **推荐** 邀请码一键开户（激活码 + Real-API 账号 + 邀请关系） |
| POST | `/api/lotus/activationCode/openGetAccountByActivationCode` | 按莲花激活码查询已绑定账号与分享码 |
| POST | `/api/lotus/activationCode/openCreateLoginTicket` | 按激活码签发一次性自动登录票（桌面 SSO） |
| POST | `/api/lotus/activationCode/openCreateRealApiAccount` | 兼容：按激活码创建/回显 Real-API 账号 |
| POST | `/api/user/loginByTicket` | 消费登录票，换取正式 JWT（公开，无需开放 Token） |

完整 URL：

- `https://real-api.yunfm.cn/api/lotus/activationCode/openRegisterByInvite`
- `https://real-api.yunfm.cn/api/lotus/activationCode/openGetAccountByActivationCode`
- `https://real-api.yunfm.cn/api/lotus/activationCode/openCreateLoginTicket`
- `https://real-api.yunfm.cn/api/lotus/activationCode/openCreateRealApiAccount`
- `https://real-api.yunfm.cn/api/user/loginByTicket`

**归属说明：** 开放接口创建的激活码归属 Lotus 账号 `admin-my`（`config.LOTUS_ACTIVATION_OPEN_OWNER_ACCOUNT`）。

> 旧接口 `openAdd`、`openCreateRealApiAccount` 仍保留兼容；新对接请优先使用 `openRegisterByInvite`，查账号/分享码用 `openGetAccountByActivationCode`，桌面自动登录用 `openCreateLoginTicket`。

---

## 1. 邀请码一键开户

**路径：** `POST /api/lotus/activationCode/openRegisterByInvite`

**说明：**

1. 校验 Real-API **邀请码**（用户「邀请奖励」页的 6 位码）  
2. 创建莲花成长体激活码（试用客户，默认最长 3 天）  
3. 创建 Real-API 账号（默认密码 `123456`，赠送 **$0.5** 算力）  
4. 将新用户 `invited_by` 设为邀请人，并为新用户分配自己的邀请码（`user_invite_code`）  
5. 按后台「邀请奖励配置」给邀请人发放**注册奖励**（受单日上限约束）  

### 请求头

| Header | 必填 | 说明 |
| --- | --- | --- |
| Authorization | 是 | `Bearer <固定Token>` |
| Content-Type | 是 | `application/json` |

### 请求参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| invite_code | string | 是 | Real-API 邀请码，6 位字母或数字 |
| expires_at | string | 否 | 激活码过期时间。支持 `YYYY-MM-DD HH:mm:ss`、`YYYY-MM-DDTHH:mm:ss`、`YYYY-MM-DD`。不传则默认当前起 **3 天**；若传则须在 3 天内 |
| max_activations | int | 否 | 最大激活次数，默认 `1`，范围 1~9999 |
| type | int | 否 | `1` 个人版（默认），`2` 企业版 |
| username | string | 否 | 自定义 Real-API 登录用户名；3~32 位，字母/数字/下划线/中文。不传则自动生成 |
| activation_code | string | 否 | 自定义莲花激活码；可不带前缀，服务端规范为 `LOTUS-2026-...` |
| remark | string | 否 | 备注，最长 255；不传则自动写入邀请信息 |

### 请求示例

```bash
curl -X POST 'https://real-api.yunfm.cn/api/lotus/activationCode/openRegisterByInvite' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer v1_lotus_act_8Km2NpQ9xR4wY7cH3dJ6sU1aV5zE0bF9qM2tX7nP4kY8' \
  -d '{
    "invite_code": "KU54EQ",
    "expires_at": "2026-10-15 23:59:59",
    "max_activations": 1,
    "type": 1,
    "remark": "外部系统开户"
  }'
```

### 成功响应示例

```json
{
  "code": 1,
  "msg": "账号创建成功",
  "data": {
    "username": "lotus_xxxxxxxxxxxx",
    "password": "123456",
    "api_key": "sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "site_url": "https://real-api.yunfm.cn",
    "user_id": 456,
    "activation_code_id": 123,
    "activation_code": "LOTUS-2026-XXXXXXXXXXXX",
    "expires_at": "2026-10-15 23:59:59",
    "max_activations": 1,
    "type": 1,
    "type_label": "个人版",
    "invite_code": "KU54EQ",
    "user_invite_code": "A3K9MX",
    "inviter_user_id": 3,
    "inviter_username": "user1",
    "invite_reward_usd": 0.5,
    "copy_text": "【Lotus-莲花成长体激活码】\n..."
  },
  "time": 1760000000
}
```

| 字段 | 说明 |
| --- | --- |
| username / password | Real-API 登录账号密码（默认密码 `123456`） |
| api_key | Real-API 调用密钥 |
| site_url | 平台地址 |
| user_id | Real-API 用户 ID |
| activation_code / activation_code_id | 莲花成长体激活码及 ID |
| expires_at / max_activations / type | 激活码属性 |
| invite_code | 本次使用的邀请码（**邀请人的码**） |
| user_invite_code | **新用户自己的分享码**（6 位，可继续邀请他人） |
| inviter_user_id / inviter_username | 邀请人 |
| invite_reward_usd | 本次实际发给邀请人的注册奖励（美元；达日上限可能为 `0`） |
| copy_text | 可直接发给客户的文案 |

### 常见失败

| msg | 说明 |
| --- | --- |
| 未授权 | Token 缺失或错误（HTTP 401） |
| 请填写邀请码 / 邀请码格式无效… | `invite_code` 缺失或格式不对 |
| 邀请码无效 / 邀请人账号不可用 | 邀请码不存在或邀请人被禁用 |
| 过期时间格式无效 / 过期时间不能超过 3 天 | `expires_at` 不合法 |
| 激活码已存在 | 自定义 `activation_code` 冲突 |
| 用户名已被使用 / 用户名须 3~32 位… | `username` 不合法或冲突 |
| 归属账号不存在 / 已禁用 | 服务端归属账号配置异常 |

---

## 2. 按激活码查询账号与分享码

**路径：** `POST /api/lotus/activationCode/openGetAccountByActivationCode`

**说明：** 用开放 Token + 莲花激活码，查询已绑定的 Real-API 用户名与该用户分享码（`user_invite_code`）。**不返回**密码 / API Key。桌面端「版本与更新」展示账户与分享码时优先调用本接口。

### 请求参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| code | string | 是 | 莲花激活码，如 `LOTUS-2026-XXXXXXXXXXXX` |

### 请求示例

```bash
curl -X POST 'https://real-api.yunfm.cn/api/lotus/activationCode/openGetAccountByActivationCode' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer v1_lotus_act_8Km2NpQ9xR4wY7cH3dJ6sU1aV5zE0bF9qM2tX7nP4kY8' \
  -d '{ "code": "LOTUS-2026-XXXXXXXXXXXX" }'
```

### 成功响应

```json
{
  "code": 1,
  "msg": "获取成功",
  "data": {
    "activation_code": "LOTUS-2026-XXXXXXXXXXXX",
    "user_id": 456,
    "username": "lotus_xxxxxxxxxxxx",
    "user_invite_code": "A3K9MX"
  },
  "time": 1760000000
}
```

| 字段 | 说明 |
| --- | --- |
| activation_code | 莲花激活码 |
| user_id | Real-API 用户 ID |
| username | Real-API 登录账号 |
| user_invite_code | 该账号的分享码（6 位） |

### 常见失败

| msg | 说明 |
| --- | --- |
| 未授权 | Token 缺失或错误（HTTP 401） |
| 请填写激活码 | `code` 为空 |
| 激活码不存在 | 激活码未找到 |
| 记录不存在或无权限 | 非开放归属账号下的激活码 |
| 该激活码尚未绑定 Real-API 账号 | 尚未开户 |
| Real-API 账号不存在 / 不可用 | 用户记录异常 |

---

## 3. 桌面端自动登录（一次性登录票）

### 3.1 签发登录票

**路径：** `POST /api/lotus/activationCode/openCreateLoginTicket`

**鉴权：** 与其它开放接口相同（`Bearer` 固定 Token）

**说明：** 按莲花激活码找到已绑定的 Real-API 用户，签发约 **90 秒** 有效、**用后即废** 的登录票，并返回可直接打开的 `login_url`。

#### 请求参数

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| code | string | 是 | 莲花激活码 |

#### 请求示例

```bash
curl -X POST 'https://real-api.yunfm.cn/api/lotus/activationCode/openCreateLoginTicket' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer v1_lotus_act_8Km2NpQ9xR4wY7cH3dJ6sU1aV5zE0bF9qM2tX7nP4kY8' \
  -d '{ "code": "LOTUS-2026-XXXXXXXXXXXX" }'
```

#### 成功响应

```json
{
  "code": 1,
  "msg": "登录票已签发",
  "data": {
    "activation_code": "LOTUS-2026-XXXXXXXXXXXX",
    "user_id": 456,
    "username": "lotus_xxxxxxxxxxxx",
    "ticket": "<jwt>",
    "expires_in": 90,
    "login_url": "https://real-api.yunfm.cn/login?ticket=<jwt>"
  }
}
```

### 3.2 消费登录票

**路径：** `POST /api/user/loginByTicket`（公开接口，无需开放 Token）

**说明：** 前端打开 `login_url` 后，用 URL 中的 `ticket` 换取与普通登录相同的 `token` / `user_info`。

#### 请求示例

```bash
curl -X POST 'https://real-api.yunfm.cn/api/user/loginByTicket' \
  -H 'Content-Type: application/json' \
  -d '{ "ticket": "<jwt>" }'
```

#### 成功响应

与 `/api/user/login` 一致：`data.token.access_token` + `data.user_info`。

#### 常见失败

| msg | 说明 |
| --- | --- |
| 登录票无效或已过期 | 票错误、过期或已被使用 |
| 账号不存在 / 账号已被禁用 | 用户状态异常 |

---

## 完整对接流程（伪代码）

```text
POST /api/lotus/activationCode/openRegisterByInvite
body: { invite_code, expires_at?, username?, ... }
→ 得到 activation_code + username / password / api_key + user_invite_code
→ 发给终端客户；邀请关系已绑定

# 之后仅展示账户 / 分享码时：
POST /api/lotus/activationCode/openGetAccountByActivationCode
body: { code: activation_code }
→ 得到 username + user_invite_code

# 桌面端点击 real-api 自动登录：
POST /api/lotus/activationCode/openCreateLoginTicket
body: { code: activation_code }
→ 打开 data.login_url
→ 站点 /login?ticket=... 调用 /api/user/loginByTicket 写入会话
```

### Python 示例

```python
import requests
import webbrowser

BASE = "https://real-api.yunfm.cn"
TOKEN = "v1_lotus_act_8Km2NpQ9xR4wY7cH3dJ6sU1aV5zE0bF9qM2tX7nP4kY8"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "Content-Type": "application/json",
}

r = requests.post(
    f"{BASE}/api/lotus/activationCode/openRegisterByInvite",
    headers=HEADERS,
    json={
        "invite_code": "KU54EQ",
        "expires_at": "2026-10-15 23:59:59",
        "max_activations": 1,
        "type": 1,
        "remark": "外部系统",
    },
    timeout=30,
)
r.raise_for_status()
body = r.json()
assert body.get("code") == 1, body
data = body["data"]
print(data["activation_code"], data["username"], data["api_key"])
print("新用户分享码:", data["user_invite_code"])
print("邀请人:", data["inviter_username"], "奖励:", data["invite_reward_usd"])

# 按激活码回查账号与分享码
q = requests.post(
    f"{BASE}/api/lotus/activationCode/openGetAccountByActivationCode",
    headers=HEADERS,
    json={"code": data["activation_code"]},
    timeout=30,
)
q.raise_for_status()
info = q.json()["data"]
print(info["username"], info["user_invite_code"])

# 签发自动登录票并打开控制台
sso = requests.post(
    f"{BASE}/api/lotus/activationCode/openCreateLoginTicket",
    headers=HEADERS,
    json={"code": data["activation_code"]},
    timeout=30,
)
sso.raise_for_status()
login_url = sso.json()["data"]["login_url"]
webbrowser.open(login_url)
```

---

## 注意事项

1. `invite_code` 为 Real-API 用户邀请码（控制台「邀请奖励」页），**不是**莲花激活码 `LOTUS-2026-...`。  
2. `invite_code`（请求/响应）= 邀请人的码；`user_invite_code` = 新开户用户自己的分享码，二者不要混用。  
3. 激活码过期时间最长 **3 天**；不传 `expires_at` 时自动按 3 天。  
4. 新建激活码客户类型固定为「试用客户」。  
5. Real-API 开户默认密码 `123456`，赠送 **$0.5** 算力；邀请人注册奖励金额与日上限以后台「邀请奖励配置」为准。  
6. 登录票约 90 秒有效、**用后即废**，请勿长期缓存；不要把账号密码拼进 URL。  
7. 本地调试可将域名换为 `http://localhost:8001`（以实际 `PORT` 为准）。

