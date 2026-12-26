# Fluid Cloud × ClassIsland 课表联动

1. 在 Fluid Cloud 登录账号 → 「社区」→「通知」页签最下方，能看到你的**令牌**和**上报地址**，点「复制上报命令」。
2. 把本目录 `fc-classisland.ps1` 放到电脑任意位置（例如 `C:\FluidCloud\fc-classisland.ps1`）。
3. 打开 ClassIsland → 设置 → 自动化 → 新建规则：
   - 触发：**上课** → 动作：**运行程序**
     ```
     powershell -ExecutionPolicy Bypass -File "C:\FluidCloud\fc-classisland.ps1" -Relay "<上报地址>" -Token "<令牌>" -State class -Subject "{{学科}}" -Lesson "{{节次}}" -Minutes 45
     ```
     （`{{学科}}`、`{{节次}}` 换成 ClassIsland 对应的时间表变量，或直接写死科目）
   - 触发：**下课** → 动作：**运行程序**，同样命令把 `-State` 改成 `break`
   - 触发：**放学** → `-State school_end`
4. 网页端切到「社区」时顶部会出现实时条：`ClassIsland · 正在上课  数学 · 第2节 · 距下课 12:30`；课间显示「课间休息」，超过 1 小时未上报自动隐藏。
