"""Draw the controlled trial from the recorded simulation samples."""

import json
from pathlib import Path

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.ticker import MultipleLocator

root = Path(__file__).parent
record = json.loads((root / 'comparison-results-v1.json').read_text(encoding='utf-8'))
font = font_manager.FontProperties(fname='C:/Windows/Fonts/msyh.ttc')
colors = {'sealed': '#146e62', 'connected': '#874316'}
labels = {'sealed': '舱壁密封', 'connected': '舱壁连通'}
series = [('sourceL', '破损舱'), ('neighborL', '相邻舱')]
fig, axes = plt.subplots(1, 2, sharex=True, sharey=True, figsize=(7.3, 3.45))
fig.subplots_adjust(left=.105, right=.963, top=.83, bottom=.23, wspace=.18)
for axis, (key, title) in zip(axes, series):
    axis.set_title(title, fontproperties=font, fontsize=12)
    axis.set_xlim(0, 16.5)
    axis.set_ylim(-35, 1245)
    axis.xaxis.set_major_locator(MultipleLocator(4))
    axis.yaxis.set_major_locator(MultipleLocator(300))
    axis.set_xlabel('模拟时间（秒）', fontproperties=font, fontsize=10)
    axis.grid(axis='y', color='#dce2df', zorder=0)
    axis.spines[['top', 'right']].set_visible(False)
    for condition, line in [('sealed', '--'), ('connected', '-')]:
        rows = record['scenarios'][condition]
        axis.plot([row['second'] for row in rows], [row[key] for row in rows], line,
                  color=colors[condition], linewidth=2, label=labels[condition], zorder=3)
        end = rows[-1]
        axis.scatter(end['second'], end[key], s=23, color=colors[condition], zorder=4)
        axis.annotate(str(round(end[key])), (end['second'], end[key]), color=colors[condition],
                      ha='right', xytext=(-6, 5), textcoords='offset points', fontsize=9)
axes[0].set_ylabel('积水量（升）', fontproperties=font, fontsize=10)
handles, legend = axes[0].get_legend_handles_labels()
fig.legend(handles, legend, loc='lower center', ncol=2, frameon=False, prop=font, bbox_to_anchor=(.5, .025))
fig.savefig(root / 'flooding-comparison.png', dpi=300, facecolor='white')
