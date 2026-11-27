"""Собирает roadmap.html: шаблон + roadmap.md + планы на одобрение, всё в одном файле.

Запуск из любой папки:  python -I docs/roadmap/build_roadmap.py
Код страницы правится только в roadmap.template.html.
"""
import json
import os
import re
import sys
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # папка проекта (над docs/)
PLACEHOLDER = "__ROADMAP_DATA__"


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def main():
    md = read(os.path.join(HERE, "roadmap.md"))
    tpl = read(os.path.join(HERE, "roadmap.template.html"))
    if tpl.count(PLACEHOLDER) != 1:
        sys.exit(f"В шаблоне должна быть ровно одна метка {PLACEHOLDER}")

    def embed(pattern, what):
        found = {}
        for rel in re.findall(pattern, md):
            path = os.path.normpath(os.path.join(ROOT, rel))
            if not path.startswith(ROOT + os.sep):
                continue  # только файлы внутри проекта
            if os.path.exists(path):
                found[rel] = read(path)
            else:
                print(f"нет файла {what}: {rel}", file=sys.stderr)
        return found

    plans = embed(r"docs/plan/[^\s)]+\.md", "плана")
    # макеты и варианты дизайна (вкладка «Дизайн») вшиваются в страницу целиком
    mockups = embed(r"docs/(?:plan|design)/[^\s)]+\.html", "макета")

    data = {"roadmap": md, "plans": plans, "mockups": mockups,
            "built": datetime.now().strftime("%d.%m.%Y %H:%M")}
    # '<' экранируем, чтобы текст не мог закрыть <script>
    blob = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    out = tpl.replace(PLACEHOLDER, blob)
    with open(os.path.join(HERE, "roadmap.html"), "w", encoding="utf-8", newline="\n") as f:
        f.write(out)
    print(f"roadmap.html: {len(out.encode('utf-8'))} байт, планов: {len(plans)}, макетов: {len(mockups)}")


if __name__ == "__main__":
    main()
