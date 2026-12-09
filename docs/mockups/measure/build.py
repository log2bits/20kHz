grid, curves = eval(open("graph.py.out").read())
FONTS = "../../../web/node_modules/@fontsource"
CSS = f"""
@font-face{{font-family:'Geist Sans';src:url({FONTS}/geist-sans/files/geist-sans-latin-400-normal.woff2);font-weight:400}}
@font-face{{font-family:'Geist Sans';src:url({FONTS}/geist-sans/files/geist-sans-latin-500-normal.woff2);font-weight:500}}
@font-face{{font-family:'Geist Sans';src:url({FONTS}/geist-sans/files/geist-sans-latin-600-normal.woff2);font-weight:600}}
@font-face{{font-family:'Geist Mono';src:url({FONTS}/geist-mono/files/geist-mono-latin-400-normal.woff2)}}
:root{{--surface-0:#000;--surface-1:#0a0a0b;--surface-2:#111113;--surface-hover:#141416;--surface-picked:#1f1f23;--line-soft:#18181b;--line-strong:#27272c;--text-main:#ededee;--text-quiet:#8b8b92;--text-off:#4a4a51;--accent:#4f8cff;--field:#141416;--warning-text:#f5c451;--grid:color-mix(in srgb,#ededee 5%,transparent);--grid-major:color-mix(in srgb,#ededee 9%,transparent);--c1:#f472b6;--c2:#f0a868;--c3:#2dd4bf;--c4:#a78bfa}}
*{{box-sizing:border-box}}body{{margin:0;width:1440px;height:900px;display:flex;background:#000;color:var(--text-main);font:13.5px/1.4 'Geist Sans',sans-serif;overflow:hidden}}
.rail{{width:64px;display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px 0 12px}}
.rail .b{{width:52px;display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 0 6px;border-radius:6px;color:var(--text-quiet);font-size:11px}}
.rail .b.on{{background:var(--surface-picked);color:var(--text-main)}}.rail .i{{width:18px;height:14px;border:1.5px solid currentColor;border-radius:3px}}
.dock{{width:330px;background:var(--surface-1);display:flex;flex-direction:column}}
.tabs{{display:flex;gap:18px;padding:16px 16px 0;height:42px;font-size:12px;color:var(--text-quiet)}}.tabs span.on{{color:var(--text-main);border-bottom:2px solid var(--accent);padding-bottom:8px}}
.sec{{padding:14px 16px;border-bottom:1px solid var(--line-soft)}}.sec h3{{margin:0 0 8px;font-size:14.5px;font-weight:600}}
.note{{color:var(--text-quiet);font-size:12px;margin:0 0 8px}}
.row{{display:grid;grid-template-columns:86px 1fr;align-items:center;min-height:32px;column-gap:10px}}.row>span:first-child{{color:var(--text-quiet)}}
.sel{{background:var(--field);border-radius:3px;height:26px;display:flex;align-items:center;justify-content:space-between;padding:0 9px}}.sel:after{{content:'v';color:var(--text-quiet);font-size:10px}}
.seg{{display:flex;background:var(--field);border-radius:3px;padding:2px;height:26px}}.seg span{{flex:1;display:flex;align-items:center;justify-content:center;color:var(--text-quiet);border-radius:2px;font-size:12.5px}}.seg span.on{{background:var(--surface-picked);color:var(--text-main)}}
.btn{{background:var(--accent);color:#000;font-weight:600;border-radius:3px;padding:4px 12px;display:inline-block}}.tbtn{{color:var(--accent)}}
.sw{{width:30px;height:16px;border-radius:8px;background:var(--accent);position:relative;justify-self:end}}.sw:after{{content:'';position:absolute;right:2px;top:2px;width:12px;height:12px;border-radius:6px;background:#000}}.sw.off{{background:var(--line-strong)}}.sw.off:after{{left:2px;right:auto;background:var(--text-quiet)}}
.meter{{height:6px;border-radius:3px;background:var(--field);position:relative;overflow:hidden}}.meter i{{position:absolute;left:0;top:0;bottom:0;background:var(--accent)}}
.mono{{font-family:'Geist Mono',monospace;font-size:12.5px}}.quiet{{color:var(--text-quiet)}}.off{{color:var(--text-off)}}.warn{{color:var(--warning-text)}}
.main{{flex:1;display:flex;flex-direction:column;min-width:0}}
.graphwrap{{position:relative;height:640px;margin:0 0 0 0}}svg text.axis{{fill:var(--text-off);font:11px 'Geist Mono'}}
.key{{position:absolute;left:10px;top:12px;font-size:12px}}.key div{{display:flex;align-items:center;gap:8px;height:20px}}.key i{{width:18px;height:2px;display:inline-block}}
.corner{{position:absolute;right:16px;top:10px;display:flex;gap:16px;align-items:center;color:var(--text-quiet)}}
table{{border-collapse:collapse;width:100%;font-size:13px}}th{{text-align:left;color:var(--text-quiet);font-weight:400;padding:4px 10px;font-size:12px}}td{{padding:4px 10px;height:30px;border-top:1px solid var(--line-soft)}}
.bottom{{padding:8px 12px;flex:1}}.bottom h4{{margin:4px 10px 6px;font-size:14.5px}}
.player{{margin-top:auto;padding:14px 16px;border-top:1px solid var(--line-soft);display:flex;gap:12px;align-items:center}}.cover{{width:44px;height:44px;background:#3a2a1a;border-radius:3px}}
.drop{{border:1px dashed var(--line-strong);border-radius:3px;padding:6px 9px;color:var(--accent)}}
"""
def graph(lines, extra=""):
    svg = f'<svg width="1046" height="640" style="display:block">{grid}'
    for d, color, width, dash in lines:
        svg += f'<path d="{curves[d]}" fill="none" stroke="{color}" stroke-width="{width}" {"stroke-dasharray=\"5 4\"" if dash else ""} />'
    return svg + extra + "</svg>"
def rail(): return '<nav class="rail"><div style="color:var(--accent);margin-bottom:12px">~</div>' + ''.join(f'<div class="b {"on" if n=="Measure" else ""}"><span class="i"></span>{n}</div>' for n in ["Library","EQ","Measure","Nodes"]) + '</nav>'
def tabs(): return '<div class="tabs"><span>Headphones</span><span>In-ear</span><span class="on">Speakers</span><span>Raw</span></div>'
def page(title, dock, key, lines, bottom, extra=""):
    return f'<!doctype html><meta charset=utf-8><title>{title}</title><style>{CSS}</style>{rail()}<div class="dock">{tabs()}{dock}</div><div class="main"><div class="graphwrap">{graph(lines, extra)}<div class="key">{key}</div><div class="corner">Spectrum <span class="sw"></span> 1/12 octave</div></div><div class="bottom">{bottom}</div></div>'
def keyrow(color, name, dash=False): return f'<div><i style="background:{color};{"background:repeating-linear-gradient(90deg,"+color+" 0 5px,transparent 5px 9px)" if dash else ""}"></i>{name}</div>'

MIC = '''<div class="sec"><h3>Which mic?</h3>
<div class="row"><span>Input</span><div class="sel">UMIK-1 (USB)</div></div>
<div class="row"><span>Calibration</span><div class="sel">7012345, 90 degree</div></div>
<div class="row"><span>Level</span><div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center"><div class="meter"><i style="width:38%"></i></div><span class="mono">-31 dBFS</span></div></div></div>'''
TABLE = '''<h4>Measurements <span class="quiet" style="font-weight:400;font-size:13px">4</span></h4><table><tr><th></th><th>Name</th><th>Taken</th><th>Level</th><th>Distortion</th><th>Noise</th><th></th></tr>
<tr><td><span style="display:inline-block;width:16px;height:2px;background:var(--c1)"></span></td><td>Left and right, seat 1</td><td class="quiet">22:41</td><td class="mono">78 dB</td><td class="mono">0.4%</td><td class="mono quiet">-52 dB</td><td class="quiet">...</td></tr>
<tr><td><span style="display:inline-block;width:16px;height:2px;background:var(--c2)"></span></td><td>Left and right, seat 2</td><td class="quiet">22:42</td><td class="mono">78 dB</td><td class="mono">0.4%</td><td class="mono quiet">-51 dB</td><td class="quiet">...</td></tr>
<tr><td><span style="display:inline-block;width:16px;height:2px;background:var(--c3)"></span></td><td>Left and right, seat 3</td><td class="quiet">22:43</td><td class="mono">77 dB</td><td class="mono warn">1.8%</td><td class="mono quiet">-50 dB</td><td class="quiet">...</td></tr>
<tr><td><span style="display:inline-block;width:16px;height:3px;background:var(--accent)"></span></td><td>Average of 3 seats</td><td class="quiet">22:43</td><td class="mono">78 dB</td><td class="off">-</td><td class="off">-</td><td class="tbtn">Add to library</td></tr></table>'''
LINES = [("seat1","var(--c1)",1.2,False),("seat2","var(--c2)",1.2,False),("seat3","var(--c3)",1.2,False),("avg","var(--accent)",2.2,False),("target","var(--text-quiet)",1.4,True)]
KEY = keyrow("var(--c1)","Seat 1")+keyrow("var(--c2)","Seat 2")+keyrow("var(--c3)","Seat 3")+keyrow("var(--accent)","Average of 3 seats")+keyrow("var(--text-quiet)","Tilted room target",True)

# M1: questions down the column, like the EQ tab.
m1 = MIC + '''<div class="sec"><h3>Measure</h3><p class="note">Plays a sweep and records it. Put the mic where your head goes, pointing at the ceiling.</p>
<div class="row"><span>Speakers</span><div class="seg"><span>Left</span><span class="on">Both</span><span>Right</span></div></div>
<div class="row"><span>Sweep</span><div class="sel">6 seconds</div></div>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span class="quiet">Seat 4 next</span><span class="btn">Measure</span></div></div>
<div class="sec"><h3>Test signal</h3>
<div class="row"><span>Sound</span><div class="sel">Pink noise</div></div>
<div class="row"><span>Band</span><div class="sel">Full range</div></div>
<div class="row"><span>Speakers</span><div class="seg"><span>Left</span><span class="on">Both</span><span>Right</span></div></div>
<div class="row"><span>Through EQ</span><span class="sw off"></span></div>
<div style="display:flex;justify-content:flex-end;margin-top:6px"><span class="tbtn">Play</span></div></div>
<div class="sec"><h3>Live</h3><div class="row"><span>RTA</span><span class="sw off"></span></div><div class="row"><span>Sound level</span><span class="mono" style="justify-self:end">68 dBA</span></div></div>'''
open("m1-questions.html","w").write(page("M1", m1, KEY, LINES, TABLE))

# M2: tool tabs inside the column.
m2 = '''<div style="padding:12px 16px 4px"><div class="seg" style="height:30px"><span class="on">Sweep</span><span>RTA</span><span>Signal</span><span>SPL</span></div></div>''' + '''<div class="sec"><h3>Sweep</h3><p class="note">Plays a sweep and records it. Put the mic where your head goes, pointing at the ceiling.</p>
<div class="row"><span>Speakers</span><div class="seg"><span>Left</span><span class="on">Both</span><span>Right</span></div></div>
<div class="row"><span>Length</span><div class="sel">6 seconds</div></div>
<div class="row"><span>Positions</span><div class="sel">3, averaged</div></div>
<div style="display:flex;justify-content:flex-end;margin-top:8px"><span class="btn">Measure seat 4</span></div></div>''' + '<div style="margin-top:auto"></div>' + MIC
open("m2-tool-tabs.html","w").write(page("M2", m2, KEY, LINES, TABLE))

# M3: a guided wizard.
m3 = '''<div class="sec"><p class="note" style="margin:0">Step 2 of 4</p><h3 style="font-size:17px;margin-top:4px">Put the mic at your seat</h3>
<p class="note" style="font-size:13.5px;color:var(--text-main)">Where your head goes when you listen, at ear height, pointing at the ceiling. Then press Measure. You'll hear a sweep from low to high.</p>
<div style="display:flex;gap:6px;margin:14px 0"><span style="flex:1;height:3px;background:var(--accent)"></span><span style="flex:1;height:3px;background:var(--accent)"></span><span style="flex:1;height:3px;background:var(--line-strong)"></span><span style="flex:1;height:3px;background:var(--line-strong)"></span></div>
<div style="display:flex;justify-content:space-between"><span class="tbtn">Back</span><span class="btn">Measure</span></div></div>
<div class="sec quiet" style="font-size:12px">1 Mic and calibration, done<br>2 Measure 3 seats<br>3 Average and check<br>4 Add to library and EQ</div>
<div class="sec"><span class="tbtn">Advanced tools</span> <span class="quiet">RTA, test signals, SPL</span></div>'''
open("m3-guided.html","w").write(page("M3", m3, KEY, LINES, TABLE))
