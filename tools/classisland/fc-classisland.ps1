<#
  Fluid Cloud × ClassIsland 课表联动上报脚本
  用法（由 ClassIsland 自动化「运行程序」调用）：
    上课： powershell -ExecutionPolicy Bypass -File fc-classisland.ps1 -Relay "<后端地址>" -Token "<登录令牌>" -State class -Subject "数学" -Lesson "第2节" -Minutes 45
    课间： powershell -ExecutionPolicy Bypass -File fc-classisland.ps1 -Relay "<后端地址>" -Token "<登录令牌>" -State break
    放学： powershell -ExecutionPolicy Bypass -File fc-classisland.ps1 -Relay "<后端地址>" -Token "<登录令牌>" -State school_end
  网页播放器 / 社区页「通知」页签顶部会自动显示「正在上课 · 数学 · 第2节 · 距下课 mm:ss」。
#>
param(
  [Parameter(Mandatory=$true)][string]$Relay,
  [Parameter(Mandatory=$true)][string]$Token,
  [ValidateSet('class','break','school_end')][string]$State = 'class',
  [string]$Subject = '',
  [string]$Lesson = '',
  [string]$Teacher = '',
  [int]$Minutes = 45
)
$ErrorActionPreference = 'Stop'
try {
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $body = @{ state = $State; subject = $Subject; lesson = $Lesson; teacher = $Teacher; starts_at = $now; ends_at = $now + $Minutes * 60 }
  $json = $body | ConvertTo-Json -Compress
  $url = $Relay.TrimEnd('/') + '/api/v4/classisland/report'
  $r = Invoke-RestMethod -Method Post -Uri $url -Headers @{ 'X-Token' = $Token } -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($json)) -TimeoutSec 10
  Write-Output ("ok: " + $r.state)
} catch {
  Write-Output ("上报失败: " + $_.Exception.Message)
  exit 1
}
