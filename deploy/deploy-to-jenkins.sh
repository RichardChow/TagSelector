#!/bin/bash

# Automated Test Tag Selector v2 - Jenkins 静态前端部署脚本
# 用途: 将前端页面、脚本、样式与最新 Suite Tag 快照部署到 Jenkins userContent 目录

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
JENKINS_HOME="${JENKINS_HOME:-/home/enm/jenkins}"
DEPLOY_DIR="${DEPLOY_DIR:-$JENKINS_HOME/userContent/test-selector}"

echo "============================================"
echo "Test Tag Selector v2 - Jenkins 部署"
echo "============================================"
echo "源目录:   $REPO_ROOT"
echo "部署目录: $DEPLOY_DIR"

required_files=(
    "tag-selector.html"
    "txt-generator.html"
    "suite-tag-tree.html"
    "tokens.css"
    "styles.css"
    "config-generator.css"
    "config.js"
    "rf-engine.js"
    "api-client.js"
    "ui-common.js"
    "script.js"
    "config-generator.js"
    "data/suite-tags.json"
    "data/suite-tags.js"
    "data/duration-baseline.json"
    "data/duration-baseline.js"
)

for rel in "${required_files[@]}"; do
    if [ ! -f "$REPO_ROOT/$rel" ]; then
        echo "❌ 找不到必需文件: $REPO_ROOT/$rel"
        exit 1
    fi
done

mkdir -p "$DEPLOY_DIR/data"

for rel in "${required_files[@]}"; do
    cp "$REPO_ROOT/$rel" "$DEPLOY_DIR/$rel"
done

chmod 755 "$DEPLOY_DIR" "$DEPLOY_DIR/data"
chmod 644 "$DEPLOY_DIR"/*.html "$DEPLOY_DIR"/*.css "$DEPLOY_DIR"/*.js "$DEPLOY_DIR"/data/*

cat > "$DEPLOY_DIR/deploy-info.txt" << EOF
Test Tag Selector v2 部署信息
=============================
部署时间: $(date)
部署用户: $(whoami)
部署目录: $DEPLOY_DIR
源目录:   $REPO_ROOT

入口页面:
- tag-selector.html   (RF 测试标签选择器)
- txt-generator.html  (部署 TXT 配置生成器)
- suite-tag-tree.html (独立离线 Tag 树视图)
EOF

echo "✅ 部署完成！"
echo "   标签选择器: ${JENKINS_URL:-http://10.91.90.109:8080/jenkins/}userContent/test-selector/tag-selector.html"
echo "   TXT 生成器: ${JENKINS_URL:-http://10.91.90.109:8080/jenkins/}userContent/test-selector/txt-generator.html"
