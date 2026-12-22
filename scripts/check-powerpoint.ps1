# Read-only integration test. Only run against the local synthetic Playwright output.
param([switch]$FullRoom)
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '..\apps\web\test-results'
$file = Get-ChildItem -LiteralPath $root -Recurse -File -Filter export.pptx | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($FullRoom) { $file=Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\.planning\artifacts\Corrected-revenue.pptx') }
if (!$file) { throw 'Run the Playwright round trip first.' }
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\packages\fixtures\revenue.pptx')).Path
$powerpoint = New-Object -ComObject PowerPoint.Application
$original = $null
$corrected = $null
try {
  $original = $powerpoint.Presentations.Open($source,-1,0,0)
  $corrected = $powerpoint.Presentations.Open($file.FullName,-1,0,0)
  if ($corrected.Slides.Count -ne 2) { throw 'Unexpected slide count' }
  foreach ($index in 1,2) {
    $slide = $corrected.Slides.Item($index)
    $oldSlide = $original.Slides.Item($index)
    if ($slide.Shapes.Count -ne $oldSlide.Shapes.Count) { throw 'Shape count mismatch' }
    $shape = $slide.Shapes.Item(1)
    $before = $oldSlide.Shapes.Item(1).TextFrame.TextRange
    $after = $shape.TextFrame.TextRange
    if ($before.Text -cne $after.Text -or $after.Font.Size -le $before.Font.Size -or
        $after.BoundWidth -gt $shape.Width -or $after.BoundHeight -gt $shape.Height -or
        $after.BoundLeft -lt $shape.Left -or $after.BoundTop -lt $shape.Top -or
        ($after.BoundLeft + $after.BoundWidth) -gt ($shape.Left + $shape.Width) -or
        ($after.BoundTop + $after.BoundHeight) -gt ($shape.Top + $shape.Height)) { throw "Native layout failed for slide $index" }
    $slide.Export((Join-Path $file.DirectoryName "native-$index.png"),'PNG',1280,720)
    [PSCustomObject]@{Slide=$index; OriginalPt=$before.Font.Size; RevisedPt=$after.Font.Size; WidthPt=$after.BoundWidth; HeightPt=$after.BoundHeight}
  }
} finally {
  if ($corrected) { $corrected.Close() }
  if ($original) { $original.Close() }
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($powerpoint)
}
