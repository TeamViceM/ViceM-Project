@echo off
rem Compiles and runs the C reader against the sample hand-off, then runs the Lua one.
rem Needs a Visual Studio with its C tools (found through vswhere) and lua on the PATH.
rem A step that fails says why: its output is shown only then.
setlocal
for %%d in ("%~dp0..") do set "ROOT=%%~fd"
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" echo vswhere.exe not found - run from a developer prompt: cl /nologo try-it\main.c /Fe:try-it\try_it.exe & exit /b 1
for /f "usebackq tokens=*" %%i in (`"%VSWHERE%" -latest -products * -property installationPath`) do set "VS=%%i"
set "BUILDLOG=%TEMP%\vicem-handoff-build.log"
call "%VS%\Common7\Tools\VsDevCmd.bat" -arch=x64 -host_arch=x64 > "%BUILDLOG%" 2>&1
where cl >nul 2>&1 || (echo no C compiler after VsDevCmd.bat - run from a developer prompt instead. Its output: & type "%BUILDLOG%" & exit /b 1)
pushd "%ROOT%"
cl /nologo /W4 try-it\main.c /Fe:try-it\try_it.exe /Fo:try-it\ > "%BUILDLOG%" 2>&1
if errorlevel 1 (echo the C reader did not build: & type "%BUILDLOG%" & exit /b 1)
cl /nologo /W4 /c write_status.c /Fo:try-it\ > "%BUILDLOG%" 2>&1
if errorlevel 1 (echo write_status.c did not build: & type "%BUILDLOG%" & exit /b 1)
set "VICEM_PARTNER_DIR=%ROOT%\sample"
echo --- the C reader
try-it\try_it.exe
echo --- the Lua reader
lua try-it\main.lua "%ROOT%" || echo lua is not on the PATH - read_session.lua is fifteen lines to try by hand
popd
