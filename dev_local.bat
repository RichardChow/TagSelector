@echo off
setlocal
chcp 65001 >nul

set "REPO_ROOT=%~dp0"
set "VENV_PY=%REPO_ROOT%server\venv\Scripts\python.exe"

if not exist "%VENV_PY%" (
    echo [TagSelector] 未检测到 server\venv，正在创建本地虚拟环境...
    python --version >nul 2>&1
    if errorlevel 1 (
        echo [ERROR] 未找到 Python，请先安装 Python 3.7+ 并加入 PATH。
        pause
        exit /b 1
    )
    python -m venv "%REPO_ROOT%server\venv"
    if errorlevel 1 (
        echo [ERROR] 创建虚拟环境失败。
        pause
        exit /b 1
    )
    "%VENV_PY%" -m pip install -r "%REPO_ROOT%server\requirements.txt"
    if errorlevel 1 (
        echo [ERROR] 安装依赖失败，请检查网络或手动执行 pip install -r server\requirements.txt。
        pause
        exit /b 1
    )
) else (
    "%VENV_PY%" -c "import flask, flask_cors" >nul 2>&1
    if errorlevel 1 (
        echo [TagSelector] 正在安装 Flask 依赖...
        "%VENV_PY%" -m pip install -r "%REPO_ROOT%server\requirements.txt"
        if errorlevel 1 (
            echo [ERROR] 安装依赖失败。
            pause
            exit /b 1
        )
    )
)

"%VENV_PY%" "%REPO_ROOT%scripts\dev_local.py" %*
if errorlevel 1 (
    echo.
    pause
    exit /b 1
)
