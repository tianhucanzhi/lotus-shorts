# 画布示例底板：案例-持械入宋

- `manifest.json` / `graph.json` 为**只读模板**，运行时只复制、不回写。
- SaaS 注册/登录时由 `ensureSampleCanvasForUser` 为每用户生成私有副本（新 projectId + ownerUserId）。
- 更新案例：改源画布后重新导出覆盖本目录，并 bump `manifest.version` / `CANVAS_SAMPLE_PACK_VERSION`。
