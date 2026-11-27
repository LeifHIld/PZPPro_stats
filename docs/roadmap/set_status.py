"""Меняет статус задачи в roadmap.md и пересобирает страницу.

Запуск:  python -I docs/roadmap/set_status.py R-01 "In Progress"
Статусы: Planned | In Progress | Testing | Done | Blocked
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
STATUSES = {"Planned", "In Progress", "Testing", "Done", "Blocked"}


def main():
    if len(sys.argv) != 3 or sys.argv[2] not in STATUSES:
        sys.exit(__doc__)
    task, status = sys.argv[1], sys.argv[2]
    path = os.path.join(HERE, "roadmap.md")
    with open(path, encoding="utf-8") as f:
        md = f.read()
    # блок задачи: от её заголовка до следующего заголовка
    m = re.search(rf"^### {re.escape(task)} ·.*?(?=^#{{2,3}} |\Z)", md, flags=re.M | re.S)
    if not m:
        sys.exit(f"Нет задачи {task}")
    block, n = re.subn(r"^- Статус: .*$", f"- Статус: {status}", m.group(0), count=1, flags=re.M)
    if not n:
        sys.exit(f"У задачи {task} нет строки «Статус»")
    md = md[:m.start()] + block + md[m.end():]
    # строка «Готово: X из N»
    total = len(re.findall(r"^### R-\d+", md, flags=re.M))
    done = len(re.findall(r"^- Статус: Done\s*$", md, flags=re.M))
    pct = round(done * 100 / total) if total else 0
    md = re.sub(r"Готово: \d+ из \d+ \(\d+ %\)", f"Готово: {done} из {total} ({pct} %)", md, count=1)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(md)
    print(f"{task}: {status} · готово {done} из {total}")
    subprocess.run([sys.executable, "-I", os.path.join(HERE, "build_roadmap.py")], check=True)


if __name__ == "__main__":
    main()
