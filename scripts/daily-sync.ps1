# Daily AI Model Sync Script for Windows Task Scheduler
# Schedule this to run once daily against your running ModelPulse server.
param(
    [string]$BaseUrl = "http://localhost:3000",
    [string]$CronSecret = ""
)

$headers = @{}
if ($CronSecret -ne "") {
    $headers["Authorization"] = "Bearer $CronSecret"
}

$response = Invoke-RestMethod -Uri "$BaseUrl/api/sync" -Method Post -Headers $headers
$response | ConvertTo-Json -Depth 4
