# Fixed read-only validation of a connector-created workbook in a separate instance.
param(
  [Parameter(Mandatory=$true)][string]$WorkbookPath,
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{64}$')][string]$ExpectedDigest
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\artifacts\agent-pc-lab'))
$file = Get-Item -LiteralPath $WorkbookPath -Force
if ($file.Directory.Parent.FullName -ne $root -or $file.Extension -ne '.xlsx' -or $file.Length -gt 6MB) {
  throw 'Not a practice workbook'
}
foreach ($entry in @($file,$file.Directory,$file.Directory.Parent)) {
  if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Invalid path'}
}
$guard = [IO.File]::Open($file.FullName,'Open','Read','Read')
$excel = $null
$book = $null
try {
  if ((Get-FileHash -InputStream $guard -Algorithm SHA256).Hash -ne $ExpectedDigest) {throw 'Changed workbook'}
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.AutomationSecurity = 3
  $excel.EnableEvents = $false
  $excel.DisplayAlerts = $false
  $book = $excel.Workbooks.Open($file.FullName,0,$true)
  if (!$book.ReadOnly -or $book.Worksheets.Count -lt 2 -or $book.Worksheets.Count -gt 100) {throw 'Unexpected workbook'}
  $totals = @(foreach ($sheet in $book.Worksheets) {
    $end = $sheet.UsedRange.Rows.Count
    if ($end -lt 6 -or $end -gt 10000) {throw 'Unexpected row count'}
    $last = $sheet.Range("A$end","I$end").Value2
    [pscustomobject]@{rows=$end-5;days=$last[1,5];wages=$last[1,7];expenses=$last[1,8];total=$last[1,9]}
  })
  ConvertTo-Json -InputObject $totals -Compress
} finally {
  try {
    if ($book) {$book.Close($false)}
  } finally {
    $guard.Dispose()
    if ($excel) {$excel.Quit()}
    foreach ($obj in @($sheet,$book,$excel)) {
      if ($obj) {[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($obj)}
    }
  }
}
