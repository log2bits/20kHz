# Draws the three update log mockups as HTML with the app's colors and fonts. The updates are
# made up, in the shape the packer's log would have: a date, what came in, from which sites.
FONTS = "../../../web/node_modules/@fontsource"
CSS = f"""
@font-face{{font-family:'Geist Sans';src:url({FONTS}/geist-sans/files/geist-sans-latin-400-normal.woff2);font-weight:400}}
@font-face{{font-family:'Geist Sans';src:url({FONTS}/geist-sans/files/geist-sans-latin-600-normal.woff2);font-weight:600}}
@font-face{{font-family:'Geist Mono';src:url({FONTS}/geist-mono/files/geist-mono-latin-400-normal.woff2)}}
:root{{--surface-0:#000;--surface-1:#0a0a0b;--surface-2:#111113;--surface-hover:#141416;--surface-picked:#1f1f23;--line-soft:#18181b;--line-strong:#27272c;--text-main:#ededee;--text-quiet:#8b8b92;--text-off:#4a4a51;--accent:#4f8cff;--field:#141416}}
*{{box-sizing:border-box}}body{{margin:0;width:1440px;height:900px;display:flex;background:#000;color:var(--text-main);font:13.5px/1.4 'Geist Sans',sans-serif;overflow:hidden}}
.rail{{width:64px;display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px 0 12px}}
.rail .b{{width:52px;display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 0 6px;border-radius:6px;color:var(--text-quiet);font-size:11px}}
.rail .b.on{{background:var(--surface-picked);color:var(--text-main)}}.rail .i{{width:18px;height:14px;border:1.5px solid currentColor;border-radius:3px}}
.dock{{width:330px;background:var(--surface-1);display:flex;flex-direction:column}}
.tabs{{display:flex;gap:18px;padding:16px 16px 0;height:42px;font-size:12px;color:var(--text-quiet)}}.tabs span.on{{color:var(--text-main);border-bottom:2px solid var(--accent);padding-bottom:8px}}
.sec{{padding:14px 16px;border-bottom:1px solid var(--line-soft)}}.sec h3{{margin:0 0 8px;font-size:14.5px;font-weight:600;display:flex;justify-content:space-between}}
.note{{color:var(--text-quiet);font-size:12px;margin:0 0 8px}}
.kv{{display:grid;grid-template-columns:130px 1fr;row-gap:6px}}.kv span:nth-child(odd){{color:var(--text-quiet)}}
.mono{{font-family:'Geist Mono',monospace;font-size:12.5px}}.quiet{{color:var(--text-quiet)}}.off{{color:var(--text-off)}}.add{{color:#7bd88f}}
.main{{flex:1;display:flex;flex-direction:column;min-width:0;position:relative;background:#000}}
table{{border-collapse:collapse;width:100%}}th{{text-align:left;font-weight:400;color:var(--text-quiet);font-size:12px;padding:8px 12px;border-bottom:1px solid var(--line-strong)}}td{{padding:7px 12px;border-bottom:1px solid var(--line-soft);vertical-align:top}}tr.on td{{background:var(--surface-picked)}}
.search{{background:var(--field);border-radius:3px;height:30px;display:flex;align-items:center;padding:0 10px;color:var(--text-quiet);margin:12px 16px}}
.brand{{display:flex;justify-content:space-between;padding:7px 16px;color:var(--text-main)}}.brand .quiet{{font-family:'Geist Mono';font-size:12px}}
.panel{{position:absolute;background:var(--surface-2);border:1px solid var(--line-strong);border-radius:6px;box-shadow:0 12px 32px #000a}}
.panel header{{display:flex;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--line-soft);font-weight:600}}
.chip{{color:var(--accent)}}
.graph{{flex:1;margin:16px;border:1px solid var(--line-soft);border-radius:4px;position:relative}}
.player{{margin-top:auto;padding:14px 16px;border-top:1px solid var(--line-soft);display:flex;gap:12px;align-items:center}}.cover{{width:44px;height:44px;background:#3a2a1a;border-radius:3px}}
"""

UPDATES = [
    ("Dec 9, 2026", "6:17 AM", 147, 0, [("Headphone Database", 147)], ["Apple AirPods Max", "Astro A50X", "ASUS ROG Delta 2", "Sony WH-1000XM6", "SteelSeries Nova Elite"]),
    ("Dec 8, 2026", "6:14 AM", 23, 2, [("Super* Review", 9), ("Hangout.Audio", 8), ("RTINGS", 4), ("Audio Amigo", 2)], ["Moondrop Blessing 3", "Truthear Nova", "Sennheiser HD 620S", "Kiwi Ears Septet"]),
    ("Dec 7, 2026", "6:15 AM", 11, 0, [("aden", 6), ("Earphones Archive", 5)], ["Simgot EA500 LM", "Dunu Kima 2", "7Hz Timeless II"]),
    ("Dec 6, 2026", "6:16 AM", 0, 0, [], []),
    ("Dec 5, 2026", "6:13 AM", 38, 1, [("Hangout.Audio", 21), ("Gadgetry Tech", 12), ("boizoff", 5)], ["HiFiMan Arya Organic", "Focal Hadenys", "ZMF Caldera"]),
    ("Dec 4, 2026", "6:15 AM", 7, 0, [("KOI", 7)], ["Tangzu Wan'er SG", "Letshuoer S12 Pro"]),
    ("Dec 3, 2026", "6:14 AM", 16, 0, [("Fox Told Me So", 10), ("Ankramutt", 6)], ["Final Audio A3000", "Moondrop Chu II"]),
]
TOTALS = [("Measurements", "40,217"), ("Products", "20,592"), ("Sites", "171"), ("Last update", "Today, 6:17 AM"), ("Updates", "Every day at 6 AM")]

def rail(on):
    names = ["Library", "EQ", "Nodes", "Measure", "Digitize", "Updates"] if on == "Updates" else ["Library", "EQ", "Nodes", "Measure", "Digitize"]
    return '<div class="rail"><div style="height:30px"></div>' + ''.join(f'<div class="b{" on" if n == on else ""}"><div class="i"></div>{n}</div>' for n in names) + '</div>'

def summary_rows():
    return ''.join(f'<span>{k}</span><span class="mono">{v}</span>' for k, v in TOTALS)

def sites_text(sites):
    return ', '.join(f'{name} <span class="quiet mono">{count}</span>' for name, count in sites) or '<span class="off">Nothing new</span>'

def update_rows(picked=0):
    rows = ''
    for index, (day, time, added, removed, sites, products) in enumerate(UPDATES):
        change = f'<span class="add">+{added}</span>' if added else '<span class="off">0</span>'
        if removed: change += f' <span class="quiet">-{removed}</span>'
        rows += f'<tr class="{"on" if index == picked else ""}"><td class="mono">{day}</td><td class="mono quiet">{time}</td><td class="mono">{change}</td><td>{sites_text(sites)}</td></tr>'
    return f'<table><tr><th style="width:130px">Date</th><th style="width:90px">Time</th><th style="width:90px">Curves</th><th>From</th></tr>{rows}</table>'

def picked_detail():
    day, time, added, removed, sites, products = UPDATES[0]
    items = ''.join(f'<tr><td>{p}</td><td class="quiet">Headphone Database</td><td class="mono quiet">B&amp;K 5128</td></tr>' for p in products)
    return f'<div style="padding:16px 16px 0"><h3 style="margin:0 0 4px;font-size:14.5px">{day}</h3><p class="note">{added} new curves. Showing 5 of {added}.</p></div><table><tr><th>Product</th><th>Site</th><th>Rig</th></tr>{items}</table>'

def u1():
    dock = f'<div class="dock"><div class="sec"><h3>Database</h3><p class="note">Every measurement site is checked once a day. New curves go in the same morning.</p><div class="kv">{summary_rows()}</div></div><div class="sec"><h3>Sites</h3><p class="note">171 sites, from squig.link, Headphone Database, peqDB, AutoEQ and RTINGS.</p><span class="chip">See every site</span></div></div>'
    main = f'<div class="main"><div style="padding:18px 16px 6px;font-weight:600;font-size:15px">Updates</div>{update_rows()}<div style="border-top:1px solid var(--line-strong);margin-top:12px">{picked_detail()}</div></div>'
    return rail("Updates") + dock + main

def library_dock(line):
    brands = ''.join(f'<div class="brand"><span>{b}</span><span class="quiet">{n}</span></div>' for b, n in [("Moondrop", 212), ("Kiwi Ears", 118), ("Sennheiser", 104), ("Truthear", 61), ("Simgot", 58), ("7Hz", 54), ("Tangzu", 53), ("Letshuoer", 49), ("Dunu", 47)])
    return f'<div class="dock"><div class="tabs"><span class="on">In-ear</span><span>Headphones</span><span>Speakers</span><span>Raw</span></div><div class="search">Search 20,592 products</div>{line}{brands}</div>'

def u2():
    line = '<div style="padding:0 16px 10px;font-size:12px" class="quiet">Database updated today, 6:17 AM. <span class="chip">What\'s new</span></div>'
    rows = ''.join(f'<tr><td class="mono">{d}</td><td class="mono">{("<span class=add>+%d</span>" % a) if a else "<span class=off>0</span>"}</td><td>{sites_text(s[:2])}</td></tr>' for d, t, a, r, s, p in UPDATES[:6])
    panel = f'<div class="panel" style="left:340px;top:96px;width:560px"><header><span>What\'s new in the database</span><span class="quiet">x</span></header><div class="kv" style="padding:12px 16px">{summary_rows()}</div><table><tr><th>Date</th><th>Curves</th><th>From</th></tr>{rows}</table><div style="padding:10px 16px" class="chip">Show older updates</div></div>'
    main = f'<div class="main"><div class="graph"></div><div class="player"><div class="cover"></div><div><div>Giorgio by Moroder</div><div class="quiet" style="font-size:12px">Daft Punk</div></div></div>{panel}</div>'
    return rail("Library") + library_dock(line) + main

def u3():
    rows = ''.join(f'<div style="padding:14px 0;border-bottom:1px solid var(--line-soft)"><div style="display:flex;justify-content:space-between"><span style="font-weight:600">{d}</span><span class="mono">{("<span class=add>+%d curves</span>" % a) if a else "<span class=off>No new curves</span>"}</span></div><div class="quiet" style="margin-top:4px">{sites_text(s)}</div>{"<div style=margin-top:4px>" + ", ".join(p) + "</div>" if p else ""}</div>' for d, t, a, r, s, p in UPDATES[:6])
    page = f'<div style="width:720px;margin:0 auto;padding:48px 0"><div class="quiet" style="font-size:12px;margin-bottom:24px">20kHz / Database updates</div><h1 style="font-size:26px;font-weight:600;margin:0 0 8px">Database updates</h1><p class="quiet" style="margin:0 0 20px">20kHz checks every measurement site once a day and adds new curves the same morning.</p><div class="kv" style="margin-bottom:28px">{summary_rows()}</div>{rows}</div>'
    return f'<div class="main" style="overflow:hidden">{page}</div>'

for name, body in [("u1-workspace", u1()), ("u2-panel", u2()), ("u3-page", u3())]:
    open(f"{name}.html", "w").write(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><body>{body}</body>")
print("wrote 3 mockups")
