"""Refresh catalog facts embedded in the single-file Atlas from saved MIT HTML.

Usage: python tools/import-catalog.py catalog.html registrar-m18a.html registrar-m18b.html
"""
import html
import itertools
import json
import re
import sys
from pathlib import Path


def plain(markup):
    markup = re.sub(r"<br\s*/?>", " ", markup)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", "", markup)).split())


def field(block, name):
    match = re.search(r'class="courseblock' + name + r'">(.*?)</span>', block, re.S)
    return plain(match[1]).strip(" ,") if match else ""


def clauses(expr):
    """Convert the catalog's parenthesized AND/OR lists to AND of OR groups."""
    expr = expr.strip()
    depth = 0
    pieces, operators = [], []
    start = 0
    for token in re.finditer(r"\(|\)|,\s*(?:and |or )?|\s+(?:and|or)\s+", expr):
        value = token[0].strip()
        if value == "(":
            depth += 1
        elif value == ")":
            depth -= 1
        elif depth == 0:
            pieces.append(expr[start:token.start()])
            operators.append(value.strip(", "))
            start = token.end()
    if operators:
        parts = [clauses(p) for p in [*pieces, expr[start:]]]
        mode = set(operators) - {""}
        if mode == {"and"}:
            return list(itertools.chain.from_iterable(parts))
        if mode != {"or"}:
            raise ValueError(expr)
        return [list(dict.fromkeys(itertools.chain.from_iterable(choice)))
                for choice in itertools.product(*parts)]
    if expr.startswith("(") and expr.endswith(")"):
        return clauses(expr[1:-1])
    return [[expr]] if expr and expr != "None" else []


def read_registrar(files):
    entries = {}
    for file in files:
        page = Path(file).read_text(encoding="utf-8", errors="replace")
        sections = re.split(r'<a name="(18\.\w+)"></a>', page)
        for number, block in zip(sections[1::2], sections[2::2]):
            info = block.split("</h3>", 1)[1].split("Prereq:", 1)[0]
            labels = re.findall(r'alt="([^"]+)"', info)
            terms = [v for v in labels if v in ("Fall", "Spring", "Summer", "IAP")]
            status = next((v for v in labels if "Not offered" in v), "")
            if "Not offered regularly" in info:
                status = "Not offered regularly; consult department"
            level = next((v for v in labels if v in ("Undergrad", "Graduate")), "")
            entries[number] = (level, status or ", ".join(terms), Path(file).name)
    return entries


def load_catalog(catalog, registrar):
    records = {}
    blocks = catalog.split('class="courseblocktitle">')[1:]
    for block in blocks:
        number, title = plain(block.split("</h4>", 1)[0]).split(" ", 1)
        number = number.replace("[J]", "J")
        base = number.removesuffix("J")
        level, offering, file = registrar[base]
        rule = field(block, "prereq").removeprefix("Prereq: ").strip()
        before, _, alongside = rule.partition("Coreq:")
        # A GIR has several accepted versions. The graph shows its standard route.
        def parse(text):
            for label, code in [("Calculus II (GIR)", "18.02"), ("Calculus I (GIR)", "18.01"),
                                ("Physics II (GIR)", "8.02"), ("Physics I (GIR)", "8.01")]:
                text = text.replace(label, code)
            return clauses(text.strip(" ;.").replace("[J]", "J").replace(" ,", ","))
        joint = re.search(r'Same subject as(.*?)(?:<br|</span>)', block, re.S)
        aliases = re.findall(r'>([A-Z\d]+\.[A-Z\d]+(?:\[J\])?)</a>', joint[1]) if joint else []
        if not rule:
            raise ValueError(f"Missing prerequisites: {number}")
        record = dict(title=title, rule=rule, p=parse(before), c=parse(alongside),
                               level=level, offering=offering, units=field(block, "hours"),
                               aliases=[v.replace("[J]", "J") for v in aliases],
                               registrar=("m18a" if "18a" in file else "m18b"))
        if number in records and record != records[number]:
            raise ValueError(f"Conflicting duplicate: {number}")
        records[number] = record
    if {key.removesuffix("J") for key in records} != set(registrar):
        raise ValueError("Catalog and Registrar subject IDs differ; review before publishing.")
    return records


if __name__ == "__main__":
    catalog, *registrar = sys.argv[1:]
    records = load_catalog(Path(catalog).read_text(encoding="utf-8"), read_registrar(registrar))
    entry = Path(__file__).resolve().parents[1] / "index.html"
    source = entry.read_text(encoding="utf-8")
    rows = [json.dumps(k) + ":" + json.dumps(v, ensure_ascii=False, separators=(",", ":"))
            for k, v in records.items()]
    data = "const catalog={\n" + ",\n".join(rows).replace("<", "\\u003c") + "\n};"
    source, count = re.subn(r"const catalog=\{.*?\};(?=\n// End MIT catalog)", lambda _: data,
                            source, flags=re.S)
    if count != 1:
        raise ValueError("Missing catalog data boundary")
    entry.write_text(source, encoding="utf-8", newline="\n")
    print(f"Verified {len(records)} catalog subjects against the Registrar.")
