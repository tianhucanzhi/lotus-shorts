
# Lotus 激活码 License API（本地软件）

面向本地客户端软件的激活码接口文档。用于验证激活码是否有效、绑定设备激活、以及定期心跳校验。

**线上域名：** [https://real-api.yunfm.cn](https://real-api.yunfm.cn/)

**鉴权：** 无需登录、无需 API Key（公开接口）

**Content-Type：** `application/json`

**统一响应格式：**

```json
{
  "code": 1,
  "msg": "说明文案",
  "data": {},
  "time": 1710000000
}
```

| 字段     | 说明                               |
| -------- | ---------------------------------- |
| `code` | `1` 成功/可用；`0` 失败/不可用 |
| `msg`  | 提示信息                           |
| `data` | 业务数据对象                       |
| `time` | Unix 时间戳（秒）                  |

本地软件建议优先判断：`code === 1` 且 `data.valid === true`。

---

## 接口列表

| 方法 | 路径                             | 说明                      |
| ---- | -------------------------------- | ------------------------- |
| POST | `/api/lotus/license/verify`    | 验证激活码（不消耗次数）  |
| POST | `/api/lotus/license/activate`  | 激活并绑定设备            |
| POST | `/api/lotus/license/heartbeat` | 心跳校验（检测禁用/过期） |

完整 URL 示例：

- `https://real-api.yunfm.cn/api/lotus/license/verify`
- `https://real-api.yunfm.cn/api/lotus/license/activate`
- `https://real-api.yunfm.cn/api/lotus/license/heartbeat`

---

## 1. 验证激活码

**路径：** `POST /api/lotus/license/verify`

**说明：** 仅校验激活码当前是否可用，**不会占用激活次数**。可选传入 `machine_id`，用于判断本机是否已激活。

### 请求参数

| 参数       | 类型   | 必填 | 说明                                     |
| ---------- | ------ | ---- | ---------------------------------------- |
| code       | string | 是   | 激活码，如`LOTUS-2026-XXXX`            |
| machine_id | string | 否   | 设备唯一标识；传入时可返回本机是否已激活 |

### 请求示例

```bash
curl -X POST "https://real-api.yunfm.cn/api/lotus/license/verify" \
  -H "Content-Type: application/json" \
  -d '{
    "code": "LOTUS-2026-5Z7O25C8YIUO",
    "machine_id": "PC-ABCD-1234"
  }'
```

### 成功响应示例

```json
{
  "code": 1,
  "msg": "激活码有效",
  "data": {
    "valid": true,
    "reason": "激活码有效",
    "code": "LOTUS-2026-5Z7O25C8YIUO",
    "status": "active",
    "is_expired": false,
    "expires_at": "2026-07-25 23:59:59",
    "type": 1,
    "type_label": "个人版",
    "note": "试用客户",
    "max_activations": 1,
    "activation_count": 0,
    "remaining_activations": 1,
    "machine_id": "PC-ABCD-1234",
    "machine_activated": false,
    "activated_at": null,
    "last_seen_at": null
  },
  "time": 1710000000
}
```

### 常见失败

| msg / reason   | 说明                                                    |
| -------------- | ------------------------------------------------------- |
| 激活码不存在   | 码错误或不存在                                          |
| 激活码已禁用   | `status=disabled`                                     |
| 激活码已过期   | 超过`expires_at`                                      |
| 激活次数已用尽 | `activation_count >= max_activations`（本机未激活时） |

---

## 2. 激活

**路径：** `POST /api/lotus/license/activate`

**说明：** 将激活码绑定到指定设备。

- 本机已激活：直接成功，刷新 `last_seen_at`
- 本机未激活且仍有剩余次数：写入激活记录，`activation_count + 1`
- 禁用 / 过期 / 次数用尽：失败

### 请求参数

| 参数         | 类型   | 必填 | 说明                     |
| ------------ | ------ | ---- | ------------------------ |
| code         | string | 是   | 激活码                   |
| machine_id   | string | 是   | 设备唯一标识（最长 128） |
| machine_name | string | 否   | 设备名称（最长 128）     |
| app_version  | string | 否   | 客户端版本（最长 32）    |

### 请求示例

```bash
curl -X POST "https://real-api.yunfm.cn/api/lotus/license/activate" \
  -H "Content-Type: application/json" \
  -d '{
    "code": "LOTUS-2026-5Z7O25C8YIUO",
    "machine_id": "PC-ABCD-1234",
    "machine_name": "DESKTOP-OFFICE",
    "app_version": "1.0.0"
  }'
```

### 成功响应示例（首次激活）

```json
{
  "code": 1,
  "msg": "激活成功",
  "data": {
    "valid": true,
    "reason": "本机已激活",
    "code": "LOTUS-2026-5Z7O25C8YIUO",
    "status": "active",
    "is_expired": false,
    "expires_at": "2099-12-31 23:59:59",
    "type": 2,
    "type_label": "企业版",
    "note": "正式客户",
    "max_activations": 1,
    "activation_count": 1,
    "remaining_activations": 0,
    "machine_id": "PC-ABCD-1234",
    "machine_activated": true,
    "activated_at": "2026-07-18 18:00:00",
    "last_seen_at": "2026-07-18 18:00:00",
    "activated": true,
    "already_activated": false
  },
  "time": 1710000000
}
```

### 成功响应示例（本机已激活过）

- `msg`: `本机已激活`
- `data.already_activated`: `true`

### 常见失败

| msg / reason        | 说明                 |
| ------------------- | -------------------- |
| 激活码不能为空      | 未传 code            |
| machine_id 不能为空 | 未传设备 ID          |
| 激活码不存在        | 码错误               |
| 激活码已禁用        | 后台禁用             |
| 激活码已过期        | 已过期               |
| 激活次数已用尽      | 名额已满且本机未激活 |

---

## 3. 心跳

**路径：** `POST /api/lotus/license/heartbeat`

**说明：** 本地软件可定期调用，用于检测激活码是否被后台禁用、是否过期，并刷新 `last_seen_at`。

要求：该 `machine_id` **必须已成功激活过**，否则返回「本机未激活」。

### 请求参数

| 参数        | 类型   | 必填 | 说明         |
| ----------- | ------ | ---- | ------------ |
| code        | string | 是   | 激活码       |
| machine_id  | string | 是   | 设备唯一标识 |
| app_version | string | 否   | 客户端版本   |

### 请求示例

```bash
curl -X POST "https://real-api.yunfm.cn/api/lotus/license/heartbeat" \
  -H "Content-Type: application/json" \
  -d '{
    "code": "LOTUS-2026-5Z7O25C8YIUO",
    "machine_id": "PC-ABCD-1234",
    "app_version": "1.0.1"
  }'
```

### 成功响应示例

```json
{
  "code": 1,
  "msg": "激活有效",
  "data": {
    "valid": true,
    "reason": "激活有效",
    "code": "LOTUS-2026-5Z7O25C8YIUO",
    "status": "active",
    "is_expired": false,
    "expires_at": "2099-12-31 23:59:59",
    "type": 1,
    "type_label": "个人版",
    "note": "正式客户",
    "max_activations": 1,
    "activation_count": 1,
    "remaining_activations": 0,
    "machine_id": "PC-ABCD-1234",
    "machine_activated": true,
    "activated_at": "2026-07-18 18:00:00",
    "last_seen_at": "2026-07-18 18:30:00"
  },
  "time": 1710000000
}
```

### 常见失败

| msg / reason | 说明                     |
| ------------ | ------------------------ |
| 本机未激活   | 该设备从未激活成功       |
| 激活码已禁用 | 后台禁用后心跳应判定失效 |
| 激活码已过期 | 过期后心跳应判定失效     |

---

## data 字段说明

| 字段                  | 类型        | 说明                                   |
| --------------------- | ----------- | -------------------------------------- |
| valid                 | bool        | 当前是否可用                           |
| reason                | string      | 状态说明                               |
| code                  | string      | 激活码                                 |
| status                | string      | `active` / `disabled`              |
| is_expired            | bool        | 是否已过期                             |
| expires_at            | string      | 过期时间`YYYY-MM-DD HH:mm:ss`        |
| type                  | int         | `1` 个人版；`2` 企业版             |
| type_label            | string      | 类型中文名                             |
| note                  | string      | 客户类型（如试用客户/正式客户）        |
| max_activations       | int         | 最大激活次数                           |
| activation_count      | int         | 已激活次数                             |
| remaining_activations | int         | 剩余可激活次数                         |
| machine_id            | string      | 请求中的设备 ID                        |
| machine_activated     | bool        | 本机是否已绑定激活                     |
| activated_at          | string/null | 本机首次激活时间                       |
| last_seen_at          | string/null | 本机最近心跳/激活时间                  |
| activated             | bool        | 仅 activate 返回：本次是否视为激活成功 |
| already_activated     | bool        | 仅 activate 返回：是否此前已激活       |

---

## 推荐调用流程（本地软件）

```text
1. 用户输入激活码
2. POST /verify（可选，先预检）
3. POST /activate（绑定本机 machine_id）
4. 本地持久化：code + machine_id + expires_at
5. 运行期间定时 POST /heartbeat（如每 6~24 小时）
6. 若 heartbeat 返回 code=0（禁用/过期/未激活）→ 提示并锁定功能
```

### machine_id 建议

- 使用稳定硬件指纹（主板 UUID / 硬盘序列号哈希等）
- 同一台电脑应长期保持不变
- 长度不超过 128 字符

---

## 相关数据表（服务端）

- `activation_codes`：激活码主表（状态、过期时间、次数上限等）
- `activation_records`：设备激活记录（`code_id` + `machine_id` 唯一）
