# Draws the three digitizer mockups as HTML with the app's colors and fonts. A made-up review
# graph stands in for a screenshot someone drops in: light background, gray grid, a red line.
import math

FONTS = "../../../web/node_modules/@fontsource"
CSS = f"""
@font-face{{font-family:'Geist Sans';src:url({FONTS}/geist-sans/files/geist-sans-latin-400-normal.woff2);font-weight:400}}
@font-face{{font-family:'Geist Sans';src:url({FONTS}/geist-sans/files/geist-sans-latin-600-normal.woff2);font-weight:600}}
@font-face{{font-family:'Geist Mono';src:url({FONTS}/geist-mono/files/geist-mono-latin-400-normal.woff2)}}
:root{{--surface-0:#000;--surface-1:#0a0a0b;--surface-2:#111113;--surface-hover:#141416;--surface-picked:#1f1f23;--line-soft:#18181b;--line-strong:#27272c;--text-main:#ededee;--text-quiet:#8b8b92;--text-off:#4a4a51;--accent:#4f8cff;--field:#141416;--warning-text:#f5c451}}
*{{box-sizing:border-box}}body{{margin:0;width:1440px;height:900px;display:flex;background:#000;color:var(--text-main);font:13.5px/1.4 'Geist Sans',sans-serif;overflow:hidden}}
.rail{{width:64px;display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px 0 12px}}
.rail .b{{width:52px;display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 0 6px;border-radius:6px;color:var(--text-quiet);font-size:11px}}
.rail .b.on{{background:var(--surface-picked);color:var(--text-main)}}.rail .i{{width:18px;height:14px;border:1.5px solid currentColor;border-radius:3px}}
.dock{{width:330px;background:var(--surface-1);display:flex;flex-direction:column}}
.tabs{{display:flex;gap:18px;padding:16px 16px 0;height:42px;font-size:12px;color:var(--text-quiet)}}.tabs span.on{{color:var(--text-main);border-bottom:2px solid var(--accent);padding-bottom:8px}}
.sec{{padding:14px 16px;border-bottom:1px solid var(--line-soft)}}.sec h3{{margin:0 0 8px;font-size:14.5px;font-weight:600;display:flex;justify-content:space-between}}
.note{{color:var(--text-quiet);font-size:12px;margin:0 0 8px}}
.row{{display:grid;grid-template-columns:86px 1fr;align-items:center;min-height:32px;column-gap:10px}}.row>span:first-child{{color:var(--text-quiet)}}
.sel{{background:var(--field);border-radius:3px;height:26px;display:flex;align-items:center;justify-content:space-between;padding:0 9px}}.sel:after{{content:'v';color:var(--text-quiet);font-size:10px}}
.box{{background:var(--field);border-radius:3px;height:26px;display:flex;align-items:center;padding:0 9px;font-family:'Geist Mono';font-size:12.5px}}
.pair{{display:grid;grid-template-columns:1fr 1fr;gap:8px}}
.seg{{display:flex;background:var(--field);border-radius:3px;padding:2px;height:26px}}.seg span{{flex:1;display:flex;align-items:center;justify-content:center;color:var(--text-quiet);border-radius:2px;font-size:12.5px}}.seg span.on{{background:var(--surface-picked);color:var(--text-main)}}
.btn{{background:var(--accent);color:#000;font-weight:600;border-radius:3px;padding:4px 12px;display:inline-block}}.tbtn{{color:var(--accent)}}
.sw{{width:30px;height:16px;border-radius:8px;background:var(--accent);position:relative;justify-self:end}}.sw:after{{content:'';position:absolute;right:2px;top:2px;width:12px;height:12px;border-radius:6px;background:#000}}
.mono{{font-family:'Geist Mono',monospace;font-size:12.5px}}.quiet{{color:var(--text-quiet)}}.off{{color:var(--text-off)}}.ok{{color:#7bd88f}}
.main{{flex:1;display:flex;flex-direction:column;min-width:0;position:relative}}
.swatch{{display:inline-block;width:14px;height:14px;border-radius:3px;background:#d43c3c;vertical-align:-2px;margin-right:6px}}
.steps{{display:flex;gap:0;padding:14px 16px;border-bottom:1px solid var(--line-soft)}}.steps span{{flex:1;color:var(--text-quiet);font-size:12.5px}}.steps span.on{{color:var(--text-main)}}.steps b{{font-family:'Geist Mono';font-weight:400;margin-right:6px}}
.toolbar{{position:absolute;left:50%;transform:translateX(-50%);top:14px;display:flex;gap:4px;background:var(--surface-2);border:1px solid var(--line-strong);border-radius:6px;padding:4px}}.toolbar span{{padding:4px 10px;border-radius:3px;color:var(--text-quiet);font-size:12.5px}}.toolbar span.on{{background:var(--surface-picked);color:var(--text-main)}}
.player{{margin-top:auto;padding:14px 16px;border-top:1px solid var(--line-soft);display:flex;gap:12px;align-items:center}}.cover{{width:44px;height:44px;background:#3a2a1a;border-radius:3px}}
"""
W, H = 1000, 600
X0, X1, Y0, Y1 = 70, 960, 40, 540

def x_of(hz): return X0 + (X1 - X0) * math.log10(hz / 20) / 3
def y_of(db): return Y1 - (Y1 - Y0) * (db + 20) / 40

def response(hz):
    bass = 6 / (1 + (hz / 120) ** 2)
    ear = 9 * math.exp(-((math.log2(hz / 2900)) ** 2) / 0.5)
    peak = 4 * math.exp(-((math.log2(hz / 6200)) ** 2) / 0.04)
    roll = -10 / (1 + (12000 / hz) ** 4)
    return bass + ear + peak + roll + 0.6 * math.sin(hz / 900)

def review_graph(overlay=True, points=True):
    grid = ''.join(f'<line x1="{x_of(f)}" x2="{x_of(f)}" y1="{Y0}" y2="{Y1}" stroke="#d6d6d6"/>' for f in [20,30,40,50,60,70,80,90,100,200,300,400,500,600,700,800,900,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000,20000])
    grid += ''.join(f'<line x1="{X0}" x2="{X1}" y1="{y_of(d)}" y2="{y_of(d)}" stroke="#d6d6d6"/>' for d in range(-20, 21, 5))
    labels = ''.join(f'<text x="{x_of(f)}" y="{Y1+18}" font-size="12" fill="#555" text-anchor="middle" font-family="Arial">{t}</text>' for f, t in [(20,"20"),(100,"100"),(1000,"1k"),(10000,"10k"),(20000,"20k")])
    labels += ''.join(f'<text x="{X0-8}" y="{y_of(d)+4}" font-size="12" fill="#555" text-anchor="end" font-family="Arial">{d}</text>' for d in range(-20, 21, 10))
    freqs = [20 * 1000 ** (i / 300) for i in range(301)]
    path = 'M' + ' L'.join(f'{x_of(f):.1f},{y_of(response(f)):.1f}' for f in freqs)
    svg = f'<svg width="{W}" height="{H}" viewBox="0 0 {W} {H}"><rect width="{W}" height="{H}" fill="#f4f4f4"/>{grid}{labels}<text x="{W/2}" y="24" font-size="15" fill="#222" text-anchor="middle" font-family="Arial" font-weight="bold">Frequency Response</text><path d="{path}" fill="none" stroke="#d43c3c" stroke-width="2.4"/>'
    if overlay:
        traced = 'M' + ' L'.join(f'{x_of(f):.1f},{y_of(response(f)):.1f}' for f in freqs if not 7400 < f < 8800)
        svg += f'<path d="{traced}" fill="none" stroke="#4f8cff" stroke-width="1.6" stroke-dasharray="1 0"/>'
        gap = x_of(7400), x_of(8800)
        svg += f'<rect x="{gap[0]}" y="{Y0}" width="{gap[1]-gap[0]}" height="{Y1-Y0}" fill="#f5c451" opacity="0.18"/>'
    if points:
        for f, label in [(100, "100 Hz"), (10000, "10 kHz")]:
            svg += f'<line x1="{x_of(f)}" x2="{x_of(f)}" y1="{Y0}" y2="{Y1}" stroke="#4f8cff" stroke-width="1.5"/><rect x="{x_of(f)-28}" y="{Y1-24}" width="56" height="18" rx="3" fill="#4f8cff"/><text x="{x_of(f)}" y="{Y1-11}" font-size="11" fill="#000" text-anchor="middle" font-family="Geist Mono">{label}</text>'
        for d, label in [(10, "10 dB"), (-10, "-10 dB")]:
            svg += f'<line x1="{X0}" x2="{X1}" y1="{y_of(d)}" y2="{y_of(d)}" stroke="#4f8cff" stroke-width="1.5"/><rect x="{X0+4}" y="{y_of(d)-20}" width="52" height="18" rx="3" fill="#4f8cff"/><text x="{X0+30}" y="{y_of(d)-7}" font-size="11" fill="#000" text-anchor="middle" font-family="Geist Mono">{label}</text>'
    return svg + '</svg>'

def rail(): return '<nav class="rail"><div style="color:var(--accent);margin-bottom:12px">~</div>' + ''.join(f'<div class="b {"on" if n=="Digitize" else ""}"><span class="i"></span>{n}</div>' for n in ["Library","EQ","Measure","Digitize","Nodes"]) + '</nav>'
def tabs(): return '<div class="tabs"><span>Headphones</span><span class="on">In-ear</span><span>Speakers</span><span>Raw</span></div>'
PLAYER = '<div class="player"><div class="cover"></div><div><div>September</div><div class="quiet" style="font-size:12px">Earth, Wind &amp; Fire</div></div></div>'
def page(title, dock, main): return f'<!doctype html><meta charset=utf-8><title>{title}</title><style>{CSS}</style>{rail()}<div class="dock">{tabs()}{dock}{PLAYER}</div><div class="main">{main}</div>'
CANVAS = lambda overlay=True, points=True: f'<div style="flex:1;display:flex;align-items:center;justify-content:center;background:var(--surface-0)">{review_graph(overlay, points)}</div>'

IMAGE = '<div class="sec"><h3>Image <span class="tbtn" style="font-weight:400;font-size:13px">Replace</span></h3><div class="row"><span>File</span><span>review-graph.png</span></div><p class="note" style="margin:0">Drop a screenshot of a graph, or paste one with Ctrl+V.</p></div>'
AXES = '''<div class="sec"><h3>Axes <span class="ok" style="font-weight:400;font-size:12.5px">Set</span></h3><p class="note">Drag the blue lines onto two labeled grid lines each way, and type what they are.</p>
<div class="row"><span>Frequency</span><div class="pair"><div class="box">100 Hz</div><div class="box">10000 Hz</div></div></div>
<div class="row"><span>Level</span><div class="pair"><div class="box">10 dB</div><div class="box">-10 dB</div></div></div></div>'''
TRACE = '''<div class="sec"><h3>Line</h3><p class="note">Click the line on the image to pick its color. It traces itself.</p>
<div class="row"><span>Color</span><div class="sel"><span><span class="swatch"></span>Red, from the image</span></div></div>
<div class="row"><span>Tolerance</span><div class="seg"><span>Tight</span><span class="on">Normal</span><span>Loose</span></div></div>
<div class="row"><span>Fix gaps</span><div class="seg"><span class="on">Draw</span><span>Erase</span></div></div>
<p class="note" style="margin:6px 0 0;color:var(--warning-text)">One gap, 7.4 to 8.8 kHz, where the line is hidden. Draw over it, or leave it and it's filled in.</p></div>'''
RESULT = '''<div class="sec"><h3>Result</h3><div class="row"><span>Name</span><div class="box" style="font-family:'Geist Sans'">Review graph</div></div>
<div class="row"><span>Points</span><span class="mono">412, 20 Hz to 20 kHz</span></div>
<div style="display:flex;justify-content:flex-end;margin-top:8px"><span class="btn">Add to library</span></div></div>'''

# G1: each step a section down the column, like Measure and EQ. The image fills the right.
open("g1-sections.html", "w").write(page("G1", IMAGE + AXES + TRACE + RESULT, CANVAS()))

# G2: numbered steps across the top of the column, one step's settings at a time.
STEPS = '<div class="steps"><span><b>1</b>Image</span><span><b>2</b>Axes</span><span class="on"><b>3</b>Line</span><span><b>4</b>Add</span></div>'
G2_DOCK = STEPS + TRACE + '<div class="sec" style="display:flex;justify-content:space-between;border:0"><span class="tbtn">Back</span><span class="btn">Next</span></div>'
open("g2-steps.html", "w").write(page("G2", G2_DOCK, CANVAS()))

# G3: the tools float on the image, and the column only holds the result.
TOOLBAR = '<div class="toolbar"><span>Move</span><span>Set axes</span><span class="on">Pick line</span><span>Draw</span><span>Erase</span></div>'
G3_DOCK = '<div class="sec"><h3>Digitize a graph</h3><p class="note">Drop a screenshot on the right. Set the axes, then click the line.</p></div>' + RESULT
open("g3-floating.html", "w").write(page("G3", G3_DOCK, CANVAS() + TOOLBAR))
